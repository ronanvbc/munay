import { QA_CATALOG_LIMITS, type QaCatalog, type QaEnv, type QaEnvSource, type QaFeature, type QaRunner, type QaWarning } from '../shared/qaAgent';
import { parseFeature } from './gherkin';
import { readManifest } from './manifest';

/** Lo que el escaneo del disco entrega al detector: rutas relativas con `/` y una forma de leerlas. */
export interface ProjectFiles {
  folder: string;
  files: string[];
  /** Contenido del archivo, o null si no se pudo leer; `tooLarge` si superaba el límite de su tipo. */
  read: (path: string) => Promise<{ text: string } | { tooLarge: true } | null>;
  /** Se dejó de recorrer por el límite de archivos. */
  truncated: boolean;
  now: number;
}

const base = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const dir = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const ENV_NAME = '[A-Za-z0-9_.-]{1,40}';
/** Une rutas del repositorio con `/`, resolviendo `.` y `..` (nunca por encima de la raíz). */
function join(...parts: string[]): string {
  const out: string[] = [];
  for (const seg of parts.join('/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return out.join('/');
}

/** Carpeta común a todas las rutas (`src/test/java`), o '' si no comparten ninguna. */
export function commonFolder(paths: string[]): string {
  if (paths.length === 0) return '';
  let parts = dir(paths[0]).split('/').filter(Boolean);
  for (const p of paths.slice(1)) {
    const other = dir(p).split('/');
    let i = 0;
    while (i < parts.length && parts[i] === other[i]) i++;
    parts = parts.slice(0, i);
  }
  return parts.join('/');
}

/** Entornos que se ven en `karate-config.js`: `env == 'qa'`, `'qa' === env` y `case 'qa':` dentro de `switch (env)`. */
export function envsInKarateConfig(text: string): string[] {
  const found = new Set<string>();
  for (const re of [new RegExp(`\\benv\\s*===?\\s*['"](${ENV_NAME})['"]`, 'g'), new RegExp(`['"](${ENV_NAME})['"]\\s*===?\\s*(?:karate\\.)?env\\b`, 'g')])
    for (const m of text.matchAll(re)) found.add(m[1]);
  if (/switch\s*\(\s*(?:karate\.)?env\s*\)/.test(text)) for (const m of text.matchAll(new RegExp(`case\\s+['"](${ENV_NAME})['"]\\s*:`, 'g'))) found.add(m[1]);
  return [...found];
}

/**
 * Ambiente por defecto según `karate-config.js`: `var env = karate.env || 'dev'` (el último literal
 * de esa expresión) o `if (!env) { env = 'dev'; }`, como en la plantilla oficial de Karate.
 */
export function defaultEnvInKarateConfig(text: string): string | null {
  const fallback = /karate\.env\s*\|\|([^;\n]*)/.exec(text)?.[1];
  const literals = fallback ? [...fallback.matchAll(new RegExp(`['"](${ENV_NAME})['"]`, 'g'))] : [];
  if (literals.length > 0) return literals[literals.length - 1][1];
  return new RegExp(`if\\s*\\(\\s*!\\s*env\\s*\\)\\s*\\{?\\s*env\\s*=\\s*['"](${ENV_NAME})['"]`).exec(text)?.[1] ?? null;
}

/**
 * Archivos de ambientes que `karate-config.js` carga y luego indexa con el ambiente:
 * `var envs = karate.read('classpath:environments.yaml'); var e = envs[env];` (o `karate.read(...)[env]`).
 * Leer un archivo cualquiera no basta: tiene que usarse como «ambiente → configuración».
 */
export function envFilesInKarateConfig(text: string): string[] {
  const out = new Set<string>();
  const file = `['"]([^'"\\n]{1,300}\\.(?:ya?ml|json))['"]`;
  for (const m of text.matchAll(new RegExp(`karate\\.read\\(\\s*${file}\\s*\\)\\s*\\[\\s*(?:karate\\.)?env\\s*\\]`, 'g'))) out.add(m[1]);
  for (const m of text.matchAll(new RegExp(`(?:var|let|const)?\\s*([A-Za-z_$][\\w$]*)\\s*=\\s*karate\\.read\\(\\s*${file}\\s*\\)`, 'g'))) {
    if (new RegExp(`\\b${m[1].replace(/\$/g, '\\$')}\\s*\\[\\s*(?:karate\\.)?[A-Za-z_$][\\w$]*\\s*\\]`).test(text)) out.add(m[2]);
  }
  return [...out];
}

const KEY = '[A-Za-z0-9_.-]{1,40}';

/**
 * Nombres de las claves de primer nivel de un YAML y, para cada una, los de su segundo nivel.
 * Solo nombres: los valores (URLs, datos) no se guardan ni salen de aquí.
 */
export function yamlKeys(text: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let current: string[] | null = null;
  let childIndent = -1;
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, '');
    if (!line.trim() || line.trimStart().startsWith('#') || line.startsWith('---') || line.startsWith('...')) continue;
    const top = new RegExp(`^["']?(${KEY})["']?\\s*:(?:\\s|$)`).exec(line);
    if (top) {
      if (!out.has(top[1]) && out.size >= QA_CATALOG_LIMITS.envs) break;
      current = out.get(top[1]) ?? [];
      out.set(top[1], current);
      childIndent = -1;
      continue;
    }
    const child = new RegExp(`^(\\s+)["']?(${KEY})["']?\\s*:(?:\\s|$)`).exec(line);
    if (!current || !child) continue;
    if (childIndent < 0) childIndent = child[1].length;
    if (child[1].length === childIndent && current.length < 100 && !current.includes(child[2])) current.push(child[2]);
  }
  return out;
}

/** Lo mismo para un JSON: claves del objeto raíz y de cada valor que sea un objeto. */
export function jsonKeys(text: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return out;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return out;
  for (const [k, v] of Object.entries(data).slice(0, QA_CATALOG_LIMITS.envs)) {
    if (!new RegExp(`^${KEY}$`).test(k)) continue;
    const children = typeof v === 'object' && v !== null && !Array.isArray(v) ? Object.keys(v).filter((c) => new RegExp(`^${KEY}$`).test(c)) : [];
    out.set(k, children.slice(0, 100));
  }
  return out;
}

/** Raíces del classpath de Java que existen en el proyecto (también dentro de módulos: `api/src/test/java`). */
function classpathRootsOf(files: string[]): string[] {
  const roots = new Set<string>();
  for (const f of files)
    for (const r of ['src/test/java', 'src/test/resources', 'src/main/resources', 'src/main/java']) {
      if (f.startsWith(`${r}/`)) roots.add(r);
      else {
        const i = f.indexOf(`/${r}/`);
        if (i >= 0) roots.add(f.slice(0, i + 1) + r);
      }
    }
  return [...roots].sort();
}

const literals = (args: string) => [...args.matchAll(/"((?:[^"\\]|\\.){0,400})"/g)].map((m) => m[1]);

/**
 * Runner de Karate (JUnit) a partir de su código, o null si el archivo no lanza Karate. Lee qué
 * carpetas lanza, su ambiente por defecto y su filtro de tags. `resolve` convierte una ruta de
 * Karate (`classpath:pagos`) en una ruta del repositorio.
 */
export function karateRunner(path: string, text: string, resolve: (karatePath: string, runnerDir: string) => string | null = () => null): QaRunner | null {
  if (!/\bKarate\.run\b|@Karate\.Test|\bRunner\.path\s*\(|\bRunner\.builder\s*\(/.test(text)) return null;
  const pkg = /^\s*package\s+([\w.]+)\s*;/m.exec(text)?.[1];
  const cls = base(path).replace(/\.java$/, '');
  const runnerDir = dir(path);

  const paths = new Set<string>();
  let empty = false;
  for (const m of text.matchAll(/(?:\bRunner\.path|\bKarate\.run|\.path)\s*\(([^)]*)\)/g)) {
    const args = literals(m[1]);
    if (args.length === 0) empty = true;
    for (const a of args) {
      const resolved = resolve(a, runnerDir);
      if (resolved !== null) paths.add(resolved);
    }
  }
  // `Karate.run()` / `.path()` sin argumentos (con relativeTo) lanza la carpeta del propio runner.
  if (paths.size === 0 && (empty || /relativeTo\s*\(/.test(text))) paths.add(runnerDir);

  const fromProperty = /karateEnv\s*\(\s*System\.getProperty\s*\(\s*"karate\.env"\s*,\s*"([^"]{1,40})"\s*\)/.exec(text)?.[1];
  const fixed = fromProperty ? undefined : /karateEnv\s*\(\s*"([^"]{1,40})"\s*\)/.exec(text)?.[1];
  const tags = [...text.matchAll(/\.tags\s*\(([^)]*)\)/g)].flatMap((m) => literals(m[1])).slice(0, QA_CATALOG_LIMITS.tagsPerItem);
  return {
    className: pkg ? `${pkg}.${cls}` : cls,
    path,
    paths: [...paths].slice(0, 50),
    defaultEnv: fromProperty ?? fixed ?? null,
    fixedEnv: fixed !== undefined,
    tags,
  };
}

const isRunnerCandidate = (p: string) => /(Runner|Test|Tests|IT)\.java$/.test(p);

/**
 * Catálogo de un proyecto Karate a partir de sus archivos. No asume ninguna estructura: busca lo
 * que Karate exige o recomienda (`*.feature`, `karate-config*.js`, `pom.xml`/`build.gradle`) y
 * usa `munay-qa.json` solo para completar o corregir lo que no se pueda deducir.
 */
export async function karateCatalog(project: ProjectFiles): Promise<QaCatalog> {
  const warnings: QaWarning[] = [];
  const warn = (w: QaWarning) => {
    if (warnings.length < QA_CATALOG_LIMITS.warnings) warnings.push(w);
  };
  const readText = async (path: string): Promise<string | null> => {
    const r = await project.read(path);
    if (r === null) warn({ code: 'unreadable', path });
    else if ('tooLarge' in r) warn({ code: 'fileTooLarge', path });
    else return r.text;
    return null;
  };
  if (project.truncated) warn({ code: 'tooManyFiles' });

  const has = new Set(project.files);
  const manifest = has.has('munay-qa.json') ? readManifest(await readText('munay-qa.json')) : null;
  if (manifest && !manifest.ok) warn({ code: 'manifestInvalid', path: 'munay-qa.json' });
  const m = manifest?.ok ? manifest.value : null;
  const excluded = (p: string) => (m?.exclude ?? []).some((e) => p === e || p.startsWith(`${e.replace(/\/+$/, '')}/`));

  // Herramienta de compilación y dependencia de Karate.
  const buildFile = has.has('pom.xml') ? 'pom.xml' : has.has('build.gradle') ? 'build.gradle' : has.has('build.gradle.kts') ? 'build.gradle.kts' : null;
  const buildTool = buildFile === null ? null : buildFile === 'pom.xml' ? 'maven' : 'gradle';
  if (buildFile === null) warn({ code: 'noBuildTool' });
  else {
    const text = await readText(buildFile);
    if (text !== null && !/karate/i.test(text)) warn({ code: 'noKarateDependency', path: buildFile });
  }

  // Entornos: karate-config-<env>.js, lo que se ve en karate-config.js y lo declarado en munay-qa.json.
  const envs = new Map<string, Set<QaEnvSource>>();
  const addEnv = (name: string, source: QaEnvSource) => {
    if (!envs.has(name) && envs.size >= QA_CATALOG_LIMITS.envs) return;
    envs.set(name, (envs.get(name) ?? new Set()).add(source));
  };
  const configs = project.files.filter((p) => base(p) === 'karate-config.js' && !excluded(p));
  if (configs.length === 0) warn({ code: 'noKarateConfig' });
  for (const p of project.files) {
    const env = new RegExp(`^karate-config-(${ENV_NAME})\\.js$`).exec(base(p))?.[1];
    if (env && !excluded(p)) addEnv(env, 'config-file');
  }
  for (const p of configs) {
    const text = await readText(p);
    if (text !== null) for (const env of envsInKarateConfig(text)) addEnv(env, 'karate-config');
  }
  // Archivo de ambientes (YAML/JSON) que karate-config.js indexa con el ambiente: sus claves de
  // primer nivel son los ambientes y las de segundo nivel, lo que hay en cada uno.
  const classpathRoots = classpathRootsOf(project.files);
  const groups = new Map<string, string[]>();
  let envFile: string | null = null;
  let configDefault: string | null = null;
  for (const p of configs) {
    const text = await project.read(p);
    if (!text || 'tooLarge' in text) continue;
    configDefault ??= defaultEnvInKarateConfig(text.text);
    for (const ref of envFilesInKarateConfig(text.text)) {
      const candidates = ref.startsWith('classpath:')
        ? [dir(p), ...classpathRoots].map((r) => join(r, ref.slice('classpath:'.length)))
        : [join(dir(p), ref.replace(/^file:/, '')), ref.replace(/^file:/, '')];
      for (const candidate of [...new Set(candidates)]) {
        const file = await project.read(candidate);
        if (!file) continue;
        if ('tooLarge' in file) {
          warn({ code: 'fileTooLarge', path: candidate });
          break;
        }
        const keys = /\.json$/i.test(candidate) ? jsonKeys(file.text) : yamlKeys(file.text);
        for (const [env, children] of keys) {
          if (!new RegExp(`^${ENV_NAME}$`).test(env)) continue;
          addEnv(env, 'env-file');
          groups.set(env, [...new Set([...(groups.get(env) ?? []), ...children])]);
        }
        envFile ??= candidate;
        break;
      }
    }
  }
  for (const env of m?.envs ?? []) addEnv(env, 'manifest');
  if (envs.size === 0) warn({ code: 'noEnvs' });

  // Features y escenarios.
  const features: QaFeature[] = [];
  for (const path of project.files.filter((p) => p.endsWith('.feature') && !excluded(p))) {
    if (features.length >= QA_CATALOG_LIMITS.features) {
      warn({ code: 'tooManyFiles' });
      break;
    }
    const text = await readText(path);
    if (text === null) continue;
    features.push({ path, ...parseFeature(text) });
  }
  if (features.length === 0) warn({ code: 'noFeatures' });

  // Runners (opcionales). Una ruta de Karate se convierte en ruta del repositorio si existe.
  const featurePaths = features.map((f) => f.path);
  const exists = (p: string) => featurePaths.some((f) => f === p || f.startsWith(`${p}/`));
  const resolveKaratePath = (raw: string, runnerDir: string): string | null => {
    const clean = raw.replace(/\\/g, '/').replace(/\/+$/, '');
    const candidates = clean.startsWith('classpath:')
      ? classpathRoots.map((r) => join(r, clean.slice('classpath:'.length)))
      : [join(runnerDir, clean), join('', clean), ...classpathRoots.map((r) => join(r, clean))];
    return candidates.find(exists) ?? null;
  };
  const runners: QaRunner[] = [];
  for (const path of project.files.filter((p) => isRunnerCandidate(p) && !excluded(p))) {
    if (runners.length >= QA_CATALOG_LIMITS.runners) break;
    const text = await readText(path);
    const runner = text === null ? null : karateRunner(path, text, resolveKaratePath);
    if (runner) runners.push(runner);
  }

  const envList: QaEnv[] = [...envs].map(([name, sources]) => ({ name, sources: [...sources], groups: groups.get(name) ?? [] }));
  return {
    framework: 'karate',
    folder: project.folder,
    buildTool,
    featuresRoot: m?.featuresRoot ?? commonFolder(features.map((f) => f.path)),
    features: features.sort((a, b) => a.path.localeCompare(b.path)),
    runners: runners.sort((a, b) => a.className.localeCompare(b.className)),
    envs: envList.sort((a, b) => a.name.localeCompare(b.name)),
    defaultEnv: m?.defaultEnv ?? (configDefault && envs.has(configDefault) ? configDefault : null),
    labels: m?.labels ?? {},
    folderEnvs: m?.envsByFolder ?? {},
    envFile,
    classpathRoots,
    warnings,
    scannedAt: project.now,
  };
}
