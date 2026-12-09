import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { QaCatalog, QaRunState } from '../shared/qaAgent';
import { checkRequest, findTool, readSummaryLine, RunManager } from './runner';

const isWindows = process.platform === 'win32';
const roots: string[] = [];
afterAll(async () => {
  for (const r of roots) await rm(r, { recursive: true, force: true });
});

const catalog: QaCatalog = {
  framework: 'karate',
  folder: '',
  buildTool: 'maven',
  featuresRoot: 'src/test/java',
  features: [{ path: 'src/test/java/app/login.feature', name: 'Login', tags: [], scenarios: [{ name: 'Entrar', line: 4, tags: [], outline: false }] }],
  runners: [
    {
      className: 'app.LoginRunner',
      path: 'src/test/java/app/LoginRunner.java',
      paths: ['src/test/java/app'],
      defaultEnv: null,
      fixedEnv: false,
      tags: ['~@ignore'],
    },
  ],
  envs: [{ name: 'qa', sources: ['env-file'], groups: [] }],
  defaultEnv: null,
  labels: {},
  folderEnvs: {},
  envFile: null,
  classpathRoots: ['src/test/java'],
  warnings: [],
  scannedAt: 0,
};

/** Proyecto con un `mvnw` de mentira que imprime lo que Karate y Maven imprimirían. */
async function fakeProject(script: { windows: string; unix: string }): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'munay-qa-run-'));
  roots.push(root);
  if (isWindows) await writeFile(join(root, 'mvnw.cmd'), script.windows.replace(/\n/g, '\r\n'));
  else await writeFile(join(root, 'mvnw'), script.unix, { mode: 0o755 });
  return root;
}

function waitEnd(manager: () => RunManager): Promise<QaRunState> {
  return new Promise((done) => {
    const check = () => {
      const log = manager().log(0);
      if (log.run && log.run.status !== 'running') done(log.run);
      else setTimeout(check, 50);
    };
    check();
  });
}

describe('petición de ejecución: solo lo que existe en el catálogo', () => {
  it('acepta runner, ambiente, feature, línea y tags válidos', () => {
    expect(
      checkRequest(
        { runner: 'app.LoginRunner', env: 'qa', target: { path: 'src/test/java/app/login.feature', line: 4 }, tags: ['@smoke,~@lento'], keepRunnerTags: false },
        catalog,
      ),
    ).toEqual({
      runner: 'app.LoginRunner',
      env: 'qa',
      target: { path: 'src/test/java/app/login.feature', line: 4 },
      tags: ['@smoke,~@lento'],
      keepRunnerTags: false,
    });
  });

  it('rechaza lo que no está en el catálogo o no es un tag', () => {
    const ok = { runner: 'app.LoginRunner', env: 'qa', target: null, tags: [], keepRunnerTags: true };
    for (const bad of [
      { ...ok, runner: 'calc.exe' },
      { ...ok, env: 'prod' },
      { ...ok, target: { path: '../../etc/passwd' } },
      { ...ok, target: { path: 'src/test/java/app/login.feature', line: 99 } },
      { ...ok, tags: ['@x & calc'] },
      { ...ok, tags: ['smoke'] },
      { ...ok, keepRunnerTags: 'no' },
      null,
    ])
      expect(() => checkRequest(bad, catalog), JSON.stringify(bad)).toThrow('invalidRun');
  });
});

describe('resumen de la salida', () => {
  it('lee el total de Karate y el resultado de Maven', () => {
    const summary = { features: null, scenarios: null, passed: null, failed: null, build: null };
    for (const line of ['features:     2 | skipped:    0 | efficiency: 0.27', 'scenarios:    3 | passed:     2 | failed: 1', '[INFO] BUILD FAILURE'])
      readSummaryLine(line, summary);
    expect(summary).toEqual({ features: 2, scenarios: 3, passed: 2, failed: 1, build: 'failure' });
  });
});

describe('herramienta', () => {
  it('prefiere el wrapper del repositorio; si no, busca en el PATH', async () => {
    const root = await fakeProject({ windows: '@echo off\n', unix: '#!/bin/sh\n' });
    expect(await findTool(root, 'maven', {})).toBe(join(root, isWindows ? 'mvnw.cmd' : 'mvnw'));
    expect(await findTool(root, 'gradle', { PATH: '' })).toBeNull();
  });
});

describe('ejecución', () => {
  it('lanza el comando con los argumentos armados aquí, guarda la salida y el resumen', async () => {
    const root = await fakeProject({
      windows: [
        '@echo off',
        'echo ARGS %*',
        'echo scenarios:    2 ^| passed:     1 ^| failed: 1',
        'echo failed features:',
        'echo app.login: login.feature:4 - match failed',
        'echo.',
        'echo [ERROR] BUILD FAILURE',
        'exit /b 1',
        '',
      ].join('\n'),
      unix: '#!/bin/sh\necho "ARGS $*"\necho "scenarios:    2 | passed:     1 | failed: 1"\necho "failed features:"\necho "app.login: login.feature:4 - match failed"\necho ""\necho "[ERROR] BUILD FAILURE"\nexit 1\n',
    });
    const events: string[] = [];
    const manager = new RunManager((e) => events.push(e.kind));
    const state = await manager.start('r1', root, catalog, {
      runner: 'app.LoginRunner',
      env: 'qa',
      target: { path: 'src/test/java/app/login.feature', line: 4 },
      tags: [],
      keepRunnerTags: true,
    });
    expect(state.status).toBe('running');
    await expect(manager.start('r1', root, catalog, { runner: 'app.LoginRunner', env: null, target: null, tags: [], keepRunnerTags: true })).rejects.toThrow(
      'runInProgress',
    );
    const end = await waitEnd(() => manager);
    expect(end).toMatchObject({
      status: 'failed',
      exitCode: 1,
      summary: { scenarios: 2, passed: 1, failed: 1, build: 'failure' },
      failures: ['app.login: login.feature:4 - match failed'],
    });
    const log = manager.log(0);
    expect(log.lines.join('\n')).toContain('-Dkarate.options=classpath:app/login.feature:4');
    expect(log.lines[0]).toContain('-Dtest=app.LoginRunner');
    expect(log.lines[0]).toContain('-Dkarate.env=qa');
    expect(manager.log(log.next).lines).toEqual([]);
    expect(events).toEqual(['runStarted', 'runEnded']);
  });

  it('detener corta la ejecución (y sus procesos hijos)', async () => {
    const root = await fakeProject({
      windows: '@echo off\necho empezando\nping -n 30 127.0.0.1 >nul\necho no-deberia-verse\n',
      unix: '#!/bin/sh\necho empezando\nsleep 30\necho no-deberia-verse\n',
    });
    const manager = new RunManager();
    await manager.start('r1', root, catalog, { runner: 'app.LoginRunner', env: null, target: null, tags: [], keepRunnerTags: true });
    await new Promise((r) => setTimeout(r, 500));
    manager.stop();
    const end = await waitEnd(() => manager);
    expect(end.status).toBe('stopped');
    expect(manager.log(0).lines.join('\n')).not.toContain('no-deberia-verse');
    expect(() => manager.stop()).toThrow('noRun');
  }, 20_000);
});
