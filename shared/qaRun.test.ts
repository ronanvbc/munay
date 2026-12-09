import { describe, expect, it } from 'vitest';
import type { QaEnv, QaFeature, QaRunner } from './qaAgent';
import {
  classpathOf,
  countRunnable,
  effectiveEnv,
  karateArgs,
  karateCommand,
  matchesTags,
  type RunContext,
  runnersFor,
  skipReason,
  suggestFolderEnvs,
} from './qaRun';

const runner = (className: string, paths: string[], extra: Partial<QaRunner> = {}): QaRunner => ({
  className,
  path: `${paths[0]}/${className.split('.').pop()}.java`,
  paths,
  defaultEnv: null,
  fixedEnv: false,
  tags: ['~@ignore'],
  ...extra,
});
const feature = (path: string, tags: string[] = [], scenarioTags: string[] = []): QaFeature => ({
  path,
  name: path,
  tags,
  scenarios: [{ name: 'E', line: 5, tags: scenarioTags, outline: false }],
});
const ctx = (over: Partial<RunContext> = {}): RunContext => ({ env: null, runner: null, tags: [], keepRunnerTags: true, folderEnvs: {}, ...over });
const skip = (f: QaFeature, c: Partial<RunContext>) => skipReason(f, f.scenarios[0], ctx(c));

describe('filtro de tags (como Karate)', () => {
  it('cada elemento a la vez; comas = «o»; ~ = «no»; un tag con valor cuenta por su nombre', () => {
    expect(matchesTags(['@smoke', '@api'], ['@smoke'])).toBe(true);
    expect(matchesTags(['@api'], ['@smoke,@api'])).toBe(true);
    expect(matchesTags(['@smoke', '@escritura'], ['@smoke', '~@escritura'])).toBe(false);
    expect(matchesTags(['@parallel=false'], ['@parallel'])).toBe(true);
    expect(matchesTags([], ['~@ignore'])).toBe(true);
    // Expresiones JS de Karate: no se evalúan, no excluyen.
    expect(matchesTags([], ["anyOf('@a')"])).toBe(true);
  });
});

describe('¿se ejecuta este escenario?', () => {
  const login = runner('app.login.LoginRunner', ['src/test/java/app/login'], { tags: ['~@ignore', '~@escritura'] });

  it('@env / @envnot según el ambiente; sin ambiente elegido no se descarta por ellos', () => {
    const soloQa = feature('src/test/java/a.feature', ['@env=qa,staging']);
    expect(skip(soloQa, { env: 'qa' })).toBeNull();
    expect(skip(soloQa, { env: 'dev' })).toEqual({ kind: 'envTag', envs: ['qa', 'staging'] });
    expect(skip(soloQa, {})).toBeNull();
    const noDev = feature('src/test/java/a.feature', [], ['@envnot=dev']);
    expect(skip(noDev, { env: 'dev' })).toEqual({ kind: 'envNotTag', envs: ['dev'] });
    expect(skip(noDev, { env: 'qa' })).toBeNull();
  });

  it('@ignore nunca; fuera de las carpetas del runner, tampoco', () => {
    expect(skip(feature('x.feature', ['@ignore']), {})).toEqual({ kind: 'ignored' });
    expect(skip(feature('src/test/java/app/pagos/p.feature'), { runner: login })).toEqual({ kind: 'notInRunner' });
  });

  it('el filtro del runner excluye; pasar --tags lo reemplaza salvo que se mantenga', () => {
    const escribe = feature('src/test/java/app/login/a.feature', [], ['@escritura', '@smoke']);
    expect(skip(escribe, { runner: login })).toEqual({ kind: 'tags', filter: ['~@escritura'] });
    expect(skip(escribe, { runner: login, tags: ['@smoke'], keepRunnerTags: false })).toBeNull();
    expect(skip(escribe, { runner: login, tags: ['@smoke'], keepRunnerTags: true })).toEqual({ kind: 'tags', filter: ['@smoke', '~@escritura'] });
  });

  it('envsByFolder: la carpeta más específica manda', () => {
    const folderEnvs = { 'src/test/java/app': ['qa', 'dev'], 'src/test/java/app/legacy': ['qa'] };
    expect(skip(feature('src/test/java/app/legacy/l.feature'), { env: 'dev', folderEnvs })).toEqual({
      kind: 'folderEnv',
      folder: 'src/test/java/app/legacy',
      envs: ['qa'],
    });
    expect(skip(feature('src/test/java/app/nuevo/n.feature'), { env: 'dev', folderEnvs })).toBeNull();
    expect(skip(feature('src/test/java/otra/o.feature'), { env: 'prod', folderEnvs })).toBeNull();
  });
});

describe('cuántos corren', () => {
  it('por runner y ambiente: un runner de una carpeta que no existe en el ambiente no corre nada', () => {
    const features = [feature('src/test/java/ventas/a.feature'), feature('src/test/java/compras/b.feature', ['@env=qa'])];
    const ventas = runner('VentasRunner', ['src/test/java/ventas']);
    const compras = runner('ComprasRunner', ['src/test/java/compras']);
    const folderEnvs = { 'src/test/java/ventas': ['dev'] };
    expect(countRunnable(features, ctx({ env: 'dev', runner: ventas, folderEnvs }))).toBe(1);
    expect(countRunnable(features, ctx({ env: 'qa', runner: ventas, folderEnvs }))).toBe(0);
    expect(countRunnable(features, ctx({ env: 'dev', runner: compras, folderEnvs }))).toBe(0);
    expect(countRunnable(features, ctx({ env: 'qa', runner: compras, folderEnvs }), { path: 'src/test/java/compras/b.feature', line: 5 })).toBe(1);
  });
});

describe('runner y ambiente', () => {
  const general = runner('Todo', ['src/test/java']);
  const pagos = runner('pagos.PagosRunner', ['src/test/java/pagos'], { defaultEnv: 'qa' });
  const fijo = runner('Fijo', ['src/test/java'], { defaultEnv: 'dev', fixedEnv: true });

  it('elige primero el runner más específico', () => {
    expect(runnersFor([general, pagos], 'src/test/java/pagos/a.feature').map((r) => r.className)).toEqual(['pagos.PagosRunner', 'Todo']);
    expect(runnersFor([pagos], 'src/test/java/otros/a.feature')).toEqual([]);
  });

  it('ambiente efectivo: fijo del runner > elegido > el del runner > el del proyecto', () => {
    expect(effectiveEnv(fijo, 'qa', 'demo')).toBe('dev');
    expect(effectiveEnv(pagos, 'staging', 'demo')).toBe('staging');
    expect(effectiveEnv(pagos, null, 'demo')).toBe('qa');
    expect(effectiveEnv(general, null, 'demo')).toBe('demo');
    expect(effectiveEnv(null, null, null)).toBeNull();
  });
});

describe('comando', () => {
  const roots = ['src/test/java', 'src/test/resources'];
  const r = runner('app.login.LoginRunner', ['src/test/java/app/login'], { tags: ['~@ignore', '~@escritura'] });

  it('classpath con la raíz que encaja', () => {
    expect(classpathOf('src/test/java/app/a.feature', roots)).toBe('classpath:app/a.feature');
    expect(classpathOf('otros/a.feature', roots)).toBe('otros/a.feature');
  });

  it('Maven: runner y ambiente; feature, línea y tags en karate.options', () => {
    expect(karateCommand({ buildTool: 'maven', runner: r, env: 'victor', tags: [], keepRunnerTags: true, classpathRoots: roots })).toBe(
      'mvn test "-Dtest=app.login.LoginRunner" "-Dkarate.env=victor"',
    );
    expect(
      karateCommand({
        buildTool: 'maven',
        runner: r,
        env: 'qa',
        target: { path: 'src/test/java/app/login/a.feature', line: 12 },
        tags: ['@smoke'],
        keepRunnerTags: true,
        classpathRoots: roots,
      }),
    ).toBe(
      'mvn test "-Dtest=app.login.LoginRunner" "-Dkarate.env=qa" "-Dkarate.options=classpath:app/login/a.feature:12 --tags @smoke --tags ~@ignore --tags ~@escritura"',
    );
  });

  it('argumentos para el agente: sin comillas, -B en Maven y nada inseguro', () => {
    expect(
      karateArgs(
        {
          buildTool: 'maven',
          runner: r,
          env: 'qa',
          target: { path: 'src/test/java/app/login/a.feature', line: 3 },
          tags: [],
          keepRunnerTags: true,
          classpathRoots: roots,
        },
        true,
      ),
    ).toEqual({
      tool: 'maven',
      args: ['-B', 'test', '-Dtest=app.login.LoginRunner', '-Dkarate.env=qa', '-Dkarate.options=classpath:app/login/a.feature:3'],
    });
    const raro = {
      buildTool: 'maven' as const,
      runner: r,
      env: 'qa%PATH%',
      target: { path: 'src/test/java/a b.feature' },
      tags: ['@x&calc'],
      keepRunnerTags: false,
      classpathRoots: roots,
    };
    expect(karateArgs(raro).args).toEqual(['test', '-Dtest=app.login.LoginRunner']);
  });

  it('Gradle; runner con ambiente fijo no lleva -Dkarate.env; nada de comillas o $ inyectados', () => {
    const fixed = { ...r, fixedEnv: true, defaultEnv: 'dev' };
    expect(karateCommand({ buildTool: 'gradle', runner: fixed, env: 'qa', tags: ['@a"b', '@ok'], keepRunnerTags: false, classpathRoots: roots })).toBe(
      './gradlew test --tests "app.login.LoginRunner" "-Dkarate.options=--tags @ok"',
    );
    expect(karateCommand({ buildTool: 'maven', runner: r, env: '$(rm)', tags: [], keepRunnerTags: true, classpathRoots: roots })).toBe(
      'mvn test "-Dtest=app.login.LoginRunner"',
    );
  });
});

describe('propuesta de envsByFolder desde el archivo de ambientes', () => {
  const env = (name: string, groups: string[]): QaEnv => ({ name, sources: ['env-file'], groups });
  const features = ['src/test/java/ventas/a.feature', 'src/test/java/compras/b.feature', 'src/test/java/comun/c.feature'].map((p) => feature(p));

  it('carpeta de primer nivel con el mismo nombre que una clave → los ambientes que la tienen', () => {
    const envs = [env('dev', ['ventas', 'compras']), env('qa', ['ventas']), env('uat', ['compras', 'otra'])];
    expect(suggestFolderEnvs({ envs, features, featuresRoot: 'src/test/java', folderEnvs: {} })).toEqual({
      'src/test/java/compras': ['dev', 'uat'],
      'src/test/java/ventas': ['dev', 'qa'],
    });
  });

  it('no propone lo que ya está en munay-qa.json ni lo que está en todos los ambientes', () => {
    const envs = [env('dev', ['ventas', 'compras']), env('qa', ['ventas'])];
    expect(suggestFolderEnvs({ envs, features, featuresRoot: 'src/test/java', folderEnvs: { 'src/test/java/compras': ['dev'] } })).toEqual({});
  });
});
