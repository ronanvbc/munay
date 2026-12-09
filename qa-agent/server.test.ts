import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseQaCatalog, parseQaLocalConfig } from '../shared/qaAgent';
import { emptyConfig } from './config';
import { Pairing } from './pairing';
import { createAgentServer } from './server';

const ORIGIN = 'https://munay.ejemplo.com';
const config = emptyConfig();
let saves = 0;
let code = '';
const pairing = new Pairing((c) => {
  code = c;
});
let server: Server;
let port = 0;
let folder = '';

/** Petición cruda (fetch no deja cambiar Host ni Origin). */
function call(method: string, path: string, opts: { body?: unknown; token?: string; origin?: string | null; host?: string } = {}) {
  return new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; data: any }>((ok, fail) => {
    const headers: Record<string, string> = { host: opts.host ?? `127.0.0.1:${port}` };
    if (opts.origin !== null) headers.origin = opts.origin ?? ORIGIN;
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    const req = request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      let text = '';
      res.on('data', (c) => {
        text += c;
      });
      res.on('end', () => ok({ status: res.statusCode ?? 0, headers: res.headers, data: text ? JSON.parse(text) : null }));
    });
    req.on('error', fail);
    if (opts.body !== undefined) req.write(JSON.stringify(opts.body));
    req.end();
  });
}

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'munay-qa-srv-'));
  await writeFile(join(folder, 'pom.xml'), '<project>karate</project>');
  await writeFile(join(folder, 'karate-config.js'), "function fn() { if (env == 'qa') {} return {}; }");
  await writeFile(join(folder, 'login.feature'), '@smoke\nFeature: Login\nScenario: Entrar');
  await writeFile(join(folder, 'local.properties'), 'password=no-debe-salir\n');
  await writeFile(join(folder, 'local.properties.example'), '# Credenciales\nuser=\npassword=\n');
  server = createAgentServer({
    origin: ORIGIN,
    config,
    save: async () => {
      saves++;
    },
    pairing,
    sha256: 'abc123',
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
});
afterAll(async () => {
  server.close();
  await rm(folder, { recursive: true, force: true });
});

describe('agente local: defensas', () => {
  it('rechaza otra web (Origin distinto o ausente) sin darle permiso CORS para leer la respuesta', async () => {
    for (const origin of ['https://malicioso.example', 'http://munay.ejemplo.com', null]) {
      const res = await call('GET', '/v1/estado', { origin });
      expect([res.status, res.data.code], String(origin)).toEqual([403, 'badOrigin']);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  it('rechaza un Host que no es este equipo (DNS rebinding)', async () => {
    for (const host of ['atacante.example:80', `munay.ejemplo.com:${port}`, `127.0.0.1:${port + 1}`]) {
      const res = await call('GET', '/v1/estado', { host });
      expect([res.status, res.data.code], host).toEqual([403, 'badHost']);
    }
  });

  it('responde el preflight de CORS solo a su web, incluido el permiso de red local de Chrome', async () => {
    const res = await call('OPTIONS', '/v1/estado');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(res.headers['access-control-allow-private-network']).toBe('true');
  });

  it('sin token: estado sí (para saber si está encendido), todo lo demás no', async () => {
    const status = await call('GET', '/v1/estado');
    expect(status.status).toBe(200);
    expect(status.data).toMatchObject({ agent: 'munay-qa', protocol: 1, sha256: 'abc123', paired: false });
    expect((await call('GET', '/v1/repos/r1')).status).toBe(401);
    expect((await call('GET', '/v1/repos/r1', { token: 'x'.repeat(43) })).status).toBe(401);
  });
});

describe('agente local: enlace, carpeta y catálogo', () => {
  let token = '';

  it('un código incorrecto no enlaza; tras 5 intentos el código cambia', async () => {
    const first = code;
    for (let i = 0; i < 4; i++) expect((await call('POST', '/v1/enlazar', { body: { code: 'ZZZ-ZZZ' } })).data.code).toBe('badCode');
    expect((await call('POST', '/v1/enlazar', { body: { code: 'ZZZ-ZZZ' } })).data.code).toBe('tooManyAttempts');
    expect(code).not.toBe(first);
  });

  it('el código correcto entrega un token (una sola vez) y solo se guarda su hash', async () => {
    const used = code;
    const res = await call('POST', '/v1/enlazar', { body: { code: used.toLowerCase() } });
    expect(res.status).toBe(200);
    token = res.data.token;
    expect(config.tokens).toHaveLength(1);
    expect(JSON.stringify(config)).not.toContain(token);
    expect((await call('POST', '/v1/enlazar', { body: { code: used } })).data.code).toBe('badCode');
    expect((await call('GET', '/v1/estado', { token })).data.paired).toBe(true);
  });

  it('vincula una carpeta válida y rechaza las que no lo son', async () => {
    expect((await call('GET', '/v1/repos/r1', { token })).data).toEqual({ folder: null, framework: null });
    expect((await call('PUT', '/v1/repos/r1', { token, body: { folder: 'relativa', framework: 'karate' } })).data.code).toBe('folderInvalid');
    expect((await call('PUT', '/v1/repos/r1', { token, body: { folder, framework: 'playwright' } })).data.code).toBe('frameworkNotReady');
    expect((await call('PUT', '/v1/repos/../etc', { token, body: { folder, framework: 'karate' } })).status).toBe(404);
    const res = await call('PUT', '/v1/repos/r1', { token, body: { folder, framework: 'karate' } });
    expect(res.status).toBe(200);
    expect(config.repos.r1.folder).toBe(folder);
  });

  it('el catálogo tiene la forma que la web acepta y no lleva contenido ni secretos', async () => {
    const res = await call('GET', '/v1/repos/r1/catalogo', { token });
    expect(res.status).toBe(200);
    const catalog = parseQaCatalog(res.data);
    expect(catalog).not.toBeNull();
    expect(catalog!.features).toEqual([
      { path: 'login.feature', name: 'Login', tags: ['@smoke'], scenarios: [{ name: 'Entrar', line: 3, tags: [], outline: false }] },
    ]);
    expect(catalog!.envs).toEqual([{ name: 'qa', sources: ['karate-config'], groups: [] }]);
    expect(JSON.stringify(res.data)).not.toContain('no-debe-salir');
    expect((await call('GET', '/v1/repos/otro/catalogo', { token })).data.code).toBe('notLinked');
  });

  it('configuración local: lee sin devolver secretos, guarda y nunca escribe fuera de las plantillas', async () => {
    const res = await call('GET', '/v1/repos/r1/config', { token });
    expect(res.status).toBe(200);
    const config = parseQaLocalConfig(res.data);
    expect(config?.files.map((f) => [f.path, f.exists, f.git])).toEqual([['local.properties', true, 'noGit']]);
    expect(config?.files[0].keys.map((k) => [k.key, k.set, k.secret, k.value])).toEqual([
      ['user', false, false, null],
      ['password', true, true, null],
    ]);
    expect(JSON.stringify(res.data)).not.toContain('no-debe-salir');

    const saved = await call('PUT', '/v1/repos/r1/config', { token, body: { file: 'local.properties', set: { user: 'ana' }, remove: [] } });
    expect(parseQaLocalConfig(saved.data)?.files[0].keys[0]).toMatchObject({ key: 'user', set: true, value: 'ana' });
    expect((await call('PUT', '/v1/repos/r1/config', { token, body: { file: 'karate-config.js', set: { a: '1' } } })).data.code).toBe('configNotFound');
    expect((await call('PUT', '/v1/repos/r1/config', { token, body: { file: 'local.properties', set: { 'a b': '1' } } })).data.code).toBe('invalidKey');
    expect((await call('PUT', '/v1/repos/r1/config', { token, body: { file: 'local.properties', set: [] } })).data.code).toBe('badRequest');
    expect((await call('GET', '/v1/repos/r1/config')).status).toBe(401);
  });

  it('desvincular olvida la carpeta', async () => {
    expect((await call('DELETE', '/v1/repos/r1', { token })).status).toBe(200);
    expect(config.repos.r1).toBeUndefined();
    expect(saves).toBeGreaterThanOrEqual(3);
  });
});

describe('parseQaCatalog (la web no confía en lo que recibe)', () => {
  const ok = {
    framework: 'karate',
    folder: 'C:/x',
    buildTool: null,
    featuresRoot: '',
    features: [],
    runners: [],
    envs: [],
    defaultEnv: null,
    labels: {},
    warnings: [],
    scannedAt: 1,
  };
  it('acepta un catálogo válido y rechaza formas inesperadas', () => {
    expect(parseQaCatalog(ok)).toEqual({ ...ok, folderEnvs: {}, envFile: null, classpathRoots: [] });
    // Campos nuevos: se leen si vienen (y se rechazan si vienen mal).
    const full = { ...ok, folderEnvs: { 'src/a': ['qa'] }, envFile: 'envs.yaml', classpathRoots: ['src/test/java'] };
    expect(parseQaCatalog(full)).toEqual(full);
    expect(parseQaCatalog({ ...ok, folderEnvs: { 'src/a': 'qa' } })).toBeNull();
    expect(parseQaCatalog({ ...ok, runners: [{ className: 'A', path: 'A.java', paths: 'x' }] })).toBeNull();
    expect(parseQaCatalog({ ...ok, runners: [{ className: 'A', path: 'A.java' }] })?.runners).toEqual([
      { className: 'A', path: 'A.java', paths: [], defaultEnv: null, fixedEnv: false, tags: [] },
    ]);
    expect(parseQaCatalog({ ...ok, features: [{ path: 'a', name: 'b', tags: [1], scenarios: [] }] })).toBeNull();
    expect(parseQaCatalog({ ...ok, warnings: [{ code: 'inventado' }] })).toBeNull();
    expect(parseQaCatalog({ ...ok, buildTool: 'ant' })).toBeNull();
    expect(parseQaCatalog({ ...ok, features: new Array(5001).fill({ path: 'a', name: 'b', tags: [], scenarios: [] }) })).toBeNull();
    expect(parseQaCatalog(null)).toBeNull();
  });
});
