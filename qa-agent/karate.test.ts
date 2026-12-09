import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { commonFolder, defaultEnvInKarateConfig, envFilesInKarateConfig, envsInKarateConfig, jsonKeys, karateCatalog, karateRunner, yamlKeys } from './karate';
import { checkFolder, scanProject } from './scan';

const roots: string[] = [];
/** Crea un proyecto de ejemplo en una carpeta temporal: { 'ruta/archivo': 'contenido' }. */
async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'munay-qa-'));
  roots.push(root);
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
  return root;
}
afterAll(async () => {
  for (const r of roots) await rm(r, { recursive: true, force: true });
});

const catalogOf = async (root: string) => karateCatalog(await scanProject(root, 1000));

const MAVEN = '<project><dependencies><dependency><groupId>io.karatelabs</groupId><artifactId>karate-junit5</artifactId></dependency></dependencies></project>';

describe('detección de un proyecto Karate (sin suponer estructura)', () => {
  it('Maven con runners, varios entornos y carpetas propias', async () => {
    const root = await project({
      'pom.xml': MAVEN,
      'src/test/java/karate-config.js': "function fn() { var env = karate.env; if (env == 'qa') {} else if ('staging' === env) {} return {}; }",
      'src/test/java/karate-config-dev.js': 'function fn() { return {}; }',
      'src/test/java/pagos/pagos.feature': '@pagos\nFeature: Pagos\n@smoke\nScenario: Pagar\n* print 1',
      'src/test/java/pagos/PagosRunner.java':
        'package pagos;\nimport com.intuit.karate.junit5.Karate;\nclass PagosRunner { @Karate.Test Karate t() { return Karate.run("pagos"); } }',
      'src/test/java/clientes/alta/alta.feature': 'Feature: Alta\nScenario Outline: Alta <x>\n* print x\nExamples:\n| x |\n| 1 |',
      'src/test/java/util/Helper.java': 'package util; class Helper {}',
      // Nada de esto debe leerse ni aparecer: compilados, dependencias y secretos.
      'target/classes/copia.feature': 'Feature: Copia compilada',
      'node_modules/x/x.feature': 'Feature: Dependencia',
      'local.properties': 'password=secreto',
      '.env': 'TOKEN=secreto',
    });
    const c = await catalogOf(root);
    expect(c.buildTool).toBe('maven');
    expect(c.featuresRoot).toBe('src/test/java');
    expect(c.features.map((f) => f.path)).toEqual(['src/test/java/clientes/alta/alta.feature', 'src/test/java/pagos/pagos.feature']);
    expect(c.features[1]).toMatchObject({ name: 'Pagos', tags: ['@pagos'], scenarios: [{ name: 'Pagar', tags: ['@smoke'], outline: false }] });
    expect(c.features[0].scenarios[0].outline).toBe(true);
    expect(c.runners).toEqual([
      {
        className: 'pagos.PagosRunner',
        path: 'src/test/java/pagos/PagosRunner.java',
        paths: ['src/test/java/pagos'],
        defaultEnv: null,
        fixedEnv: false,
        tags: [],
      },
    ]);
    expect(c.envs).toEqual([
      { name: 'dev', sources: ['config-file'], groups: [] },
      { name: 'qa', sources: ['karate-config'], groups: [] },
      { name: 'staging', sources: ['karate-config'], groups: [] },
    ]);
    expect(c.classpathRoots).toEqual(['src/test/java']);
    expect(c.warnings).toEqual([]);
    expect(JSON.stringify(c)).not.toContain('secreto');
  });

  it('Gradle, features en resources, sin runners: funciona igual y avisa de lo que falta', async () => {
    const root = await project({
      'build.gradle.kts': 'dependencies { testImplementation("io.karatelabs:karate-junit5:1.5.1") }',
      'src/test/resources/api/usuarios.feature': 'Feature: Usuarios\nScenario: Listar\n* print 1',
    });
    const c = await catalogOf(root);
    expect([c.buildTool, c.featuresRoot, c.runners.length]).toEqual(['gradle', 'src/test/resources/api', 0]);
    expect(c.warnings.map((w) => w.code)).toEqual(['noKarateConfig', 'noEnvs']);
  });

  it('munay-qa.json completa entornos, nombres y exclusiones; si está mal escrito se ignora con aviso', async () => {
    const root = await project({
      'pom.xml': MAVEN,
      'munay-qa.json': JSON.stringify({
        envs: ['demo', 'qa'],
        defaultEnv: 'qa',
        exclude: ['tests/viejo'],
        labels: { 'tests/nuevo': 'Módulo nuevo' },
        featuresRoot: 'tests',
      }),
      'tests/karate-config.js': 'function fn() { return {}; }',
      'tests/nuevo/a.feature': 'Feature: A\nScenario: a',
      'tests/viejo/b.feature': 'Feature: B\nScenario: b',
    });
    const c = await catalogOf(root);
    expect(c.features.map((f) => f.path)).toEqual(['tests/nuevo/a.feature']);
    expect([c.featuresRoot, c.defaultEnv, c.labels]).toEqual(['tests', 'qa', { 'tests/nuevo': 'Módulo nuevo' }]);
    expect(c.envs.map((e) => e.name)).toEqual(['demo', 'qa']);

    await writeFile(join(root, 'munay-qa.json'), '{ esto no es json');
    const broken = await catalogOf(root);
    expect(broken.warnings).toContainEqual({ code: 'manifestInvalid', path: 'munay-qa.json' });
    expect(broken.features).toHaveLength(2);
  });

  it('ambientes desde el YAML que karate-config.js indexa con el ambiente (solo nombres de claves)', async () => {
    const root = await project({
      'pom.xml': MAVEN,
      'src/test/java/karate-config.js':
        "function fn() { var env = karate.env || ENV_DEF[app] || 'demo'; var envs = karate.read('classpath:environments.yaml'); var e = envs[env]; return e; }",
      'src/test/java/environments.yaml': [
        '# ambientes',
        'demo:   # por defecto',
        '  ventas:',
        '    baseUrl: https://secreto.ejemplo/demo',
        '  compras:',
        '    baseUrl: https://x',
        'victor:',
        '  ventas: { baseUrl: "https://y" }',
      ].join('\n'),
      'src/test/java/ventas/LoginRunner.java':
        'package ventas;\nclass LoginRunner { void t() { Runner.path("classpath:ventas").karateEnv(System.getProperty("karate.env", "victor")).tags("~@ignore", "~@escritura").parallel(1); } }',
      'src/test/java/ventas/login.feature': 'Feature: Login\nScenario: Entrar',
      'src/test/resources/datos.json': '{"no": "se lee"}',
    });
    const c = await catalogOf(root);
    expect(c.envs).toEqual([
      { name: 'demo', sources: ['env-file'], groups: ['ventas', 'compras'] },
      { name: 'victor', sources: ['env-file'], groups: ['ventas'] },
    ]);
    expect([c.envFile, c.defaultEnv]).toEqual(['src/test/java/environments.yaml', 'demo']);
    expect(c.runners[0]).toMatchObject({ paths: ['src/test/java/ventas'], defaultEnv: 'victor', fixedEnv: false, tags: ['~@ignore', '~@escritura'] });
    expect(JSON.stringify(c)).not.toContain('secreto');
    expect(c.warnings).toEqual([]);
  });

  it('una carpeta sin pruebas ni proyecto: avisos claros, sin fallar', async () => {
    const root = await project({ 'package.json': '{}' });
    const c = await catalogOf(root);
    expect(c.features).toEqual([]);
    expect(c.warnings.map((w) => w.code)).toEqual(['noBuildTool', 'noKarateConfig', 'noEnvs', 'noFeatures']);
  });

  it('archivos demasiado grandes no se leen', async () => {
    const root = await project({ 'pom.xml': MAVEN, 'enorme.feature': `Feature: X\n${'#'.repeat(600 * 1024)}` });
    expect((await catalogOf(root)).warnings).toContainEqual({ code: 'fileTooLarge', path: 'enorme.feature' });
  });
});

describe('comprobación de la carpeta que escribe la persona', () => {
  it('debe ser absoluta, existir y parecer un proyecto (no vale, p. ej., una carpeta cualquiera del disco)', async () => {
    const root = await project({ 'pom.xml': MAVEN });
    const empty = await project({ 'docs/nota.txt': 'x' });
    expect(await checkFolder(root)).toBe('ok');
    expect(await checkFolder(empty)).toBe('folderNotProject');
    expect(await checkFolder('relativa/carpeta')).toBe('folderInvalid');
    expect(await checkFolder(join(root, 'no-existe'))).toBe('folderInvalid');
    expect(await checkFolder('')).toBe('folderInvalid');
  });
});

describe('piezas sueltas', () => {
  it('carpeta común de las features', () => {
    expect(commonFolder(['a/b/c/x.feature', 'a/b/d/y.feature'])).toBe('a/b');
    expect(commonFolder(['x.feature', 'a/y.feature'])).toBe('');
    expect(commonFolder([])).toBe('');
  });

  it('entornos en karate-config.js: comparaciones y switch (env)', () => {
    expect(envsInKarateConfig('if (env === \'dev\') {} if ("uat" == karate.env) {}').sort()).toEqual(['dev', 'uat']);
    expect(envsInKarateConfig('switch (env) { case \'qa\': break; case "prod": break; }').sort()).toEqual(['prod', 'qa']);
    // Un switch sobre otra cosa no inventa entornos.
    expect(envsInKarateConfig("switch (tipo) { case 'natural': break; }")).toEqual([]);
  });

  it('solo cuenta como runner una clase que lanza Karate', () => {
    expect(
      karateRunner('a/XRunner.java', 'package a.b;\nclass X { Karate t() { return Karate.run("x").relativeTo(getClass()); } }', (p, d) => `${d}/${p}`),
    ).toEqual({
      className: 'a.b.XRunner',
      path: 'a/XRunner.java',
      paths: ['a/x'],
      defaultEnv: null,
      fixedEnv: false,
      tags: [],
    });
    expect(karateRunner('a/UtilTest.java', 'class UtilTest { void t() {} }')).toBeNull();
  });

  it('runner: carpetas que lanza, ambiente fijo o por defecto, y sin argumentos = su propia carpeta', () => {
    const fixed = karateRunner('t/R.java', 'class R { void t() { Runner.path("classpath:a", "classpath:b").karateEnv("qa").parallel(1); } }', (p) =>
      p.replace('classpath:', 'src/'),
    );
    expect(fixed).toMatchObject({ paths: ['src/a', 'src/b'], defaultEnv: 'qa', fixedEnv: true });
    expect(karateRunner('t/R.java', '@Karate.Test Karate t() { return Karate.run().relativeTo(getClass()); }')?.paths).toEqual(['t']);
    // Una ruta que no existe en el repositorio no se inventa.
    expect(karateRunner('t/R.java', 'class R { void t() { Runner.path("classpath:nada").parallel(1); } }')?.paths).toEqual([]);
  });

  it('karate-config.js: archivo de ambientes y ambiente por defecto', () => {
    expect(envFilesInKarateConfig("var cfg = karate.read('classpath:envs.json'); var e = cfg[karate.env];")).toEqual(['classpath:envs.json']);
    expect(envFilesInKarateConfig("var e = karate.read('file:conf/envs.yml')[env];")).toEqual(['file:conf/envs.yml']);
    // Leerlo sin indexarlo con el ambiente no lo convierte en archivo de ambientes.
    expect(envFilesInKarateConfig("var datos = karate.read('classpath:datos.json'); return datos.x;")).toEqual([]);
    expect(defaultEnvInKarateConfig("var env = karate.env || 'dev';")).toBe('dev');
    expect(defaultEnvInKarateConfig("var env = karate.env; if (!env) { env = 'qa'; }")).toBe('qa');
    expect(defaultEnvInKarateConfig('var env = karate.env;')).toBeNull();
  });

  it('claves de YAML y JSON: primer nivel y su segundo nivel, sin valores', () => {
    expect([...yamlKeys('---\n"dev":\n    api: 1\n    web:\n      deep: 2\nqa: {}\n# x: comentario\n')]).toEqual([
      ['dev', ['api', 'web']],
      ['qa', []],
    ]);
    expect([...jsonKeys('{"dev": {"api": 1}, "qa": 2, "mal clave": {}}')]).toEqual([
      ['dev', ['api']],
      ['qa', []],
    ]);
    expect(jsonKeys('no json').size).toBe(0);
  });
});
