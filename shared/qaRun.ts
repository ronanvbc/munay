/**
 * «Qué corre y dónde»: reglas de Karate para decidir si un escenario se ejecuta en un ambiente y
 * con un runner, y el comando para lanzarlo. Funciones puras: las usa la web para mostrar el
 * catálogo y las usará el agente para ejecutar (Fase 3), así ambos deciden exactamente igual.
 *
 * Reglas (las de Karate, no de ningún proyecto concreto):
 *   - `@ignore` nunca se ejecuta.
 *   - `@env=a,b` solo corre en esos ambientes; `@envnot=a,b` corre en todos menos esos.
 *   - El filtro de tags: cada elemento se cumple a la vez; dentro, las comas son «o» y `~` es «no».
 *     Los tags de la Feature valen para todos sus escenarios.
 *   - `-Dkarate.options=--tags …` REEMPLAZA el filtro de tags del runner (por eso se ofrece
 *     mantenerlo añadiéndolo de nuevo).
 * Y una de Munay: `envsByFolder` de `munay-qa.json` dice en qué ambientes funciona cada carpeta.
 */
import type { QaCatalog, QaFeature, QaRunner, QaScenario } from './qaAgent';

const tagName = (tag: string) => (tag.includes('=') ? tag.slice(0, tag.indexOf('=')) : tag);
const tagValues = (tags: string[], name: string) =>
  tags
    .filter((t) => tagName(t) === name && t.includes('='))
    .flatMap((t) =>
      t
        .slice(t.indexOf('=') + 1)
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
    );

/** ¿Los tags cumplen el filtro? Un filtro que no se entiende (expresiones JS de Karate) no excluye nada. */
export function matchesTags(tags: string[], filter: string[]): boolean {
  const has = (selector: string) => tags.includes(selector) || tags.some((t) => tagName(t) === selector);
  return filter.every((expr) => {
    if (expr.includes('(')) return true;
    const parts = expr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.length === 0 || parts.some((p) => (p.startsWith('~') ? !has(p.slice(1)) : has(p)));
  });
}

const inside = (path: string, folder: string) => folder === '' || path === folder || path.startsWith(`${folder}/`);

/** ¿El runner lanza esta feature (o carpeta)? */
export const runnerCovers = (runner: QaRunner, path: string) => runner.paths.some((p) => inside(path, p));

/** Runners que lanzan la feature, del más específico (carpeta más profunda) al más general. */
export function runnersFor(runners: QaRunner[], path: string): QaRunner[] {
  const depth = (r: QaRunner) => Math.max(...r.paths.filter((p) => inside(path, p)).map((p) => p.length));
  return runners.filter((r) => runnerCovers(r, path)).sort((a, b) => depth(b) - depth(a) || a.className.localeCompare(b.className));
}

/** Ambientes de la carpeta más específica de `envsByFolder` que contiene la ruta (null = sin restricción). */
function folderEnvsFor(folderEnvs: Record<string, string[]>, path: string): { folder: string; envs: string[] } | null {
  let best: string | null = null;
  for (const folder of Object.keys(folderEnvs)) if (inside(path, folder) && (best === null || folder.length > best.length)) best = folder;
  return best === null ? null : { folder: best, envs: folderEnvs[best] };
}

/** Ambiente con el que correría: el fijo del runner, el elegido, el del runner o el del proyecto. */
export function effectiveEnv(runner: QaRunner | null, chosen: string | null, projectDefault: string | null): string | null {
  if (runner?.fixedEnv) return runner.defaultEnv;
  return chosen ?? runner?.defaultEnv ?? projectDefault;
}

export interface RunContext {
  env: string | null;
  runner: QaRunner | null;
  /** Filtro de tags que se pasará con `--tags`; vacío = el del runner. */
  tags: string[];
  /** Al pasar `--tags`, añadir también el filtro del runner (si no, Karate lo reemplaza). */
  keepRunnerTags: boolean;
  folderEnvs: Record<string, string[]>;
}

/** Por qué un escenario NO se ejecuta (para mostrarlo), o null si se ejecuta. */
export type SkipReason =
  | { kind: 'notInRunner' }
  | { kind: 'folderEnv'; folder: string; envs: string[] }
  | { kind: 'ignored' }
  | { kind: 'envTag'; envs: string[] }
  | { kind: 'envNotTag'; envs: string[] }
  | { kind: 'tags'; filter: string[] };

/** El filtro de tags que de verdad aplica Karate en este contexto. */
function activeTagFilter(ctx: Pick<RunContext, 'runner' | 'tags' | 'keepRunnerTags'>): string[] {
  const runnerTags = ctx.runner?.tags ?? [];
  if (ctx.tags.length === 0) return runnerTags;
  return ctx.keepRunnerTags ? [...ctx.tags, ...runnerTags] : ctx.tags;
}

export function skipReason(feature: QaFeature, scenario: QaScenario, ctx: RunContext): SkipReason | null {
  if (ctx.runner && !runnerCovers(ctx.runner, feature.path)) return { kind: 'notInRunner' };
  const env = ctx.env;
  const scope = folderEnvsFor(ctx.folderEnvs, feature.path);
  if (env && scope && !scope.envs.includes(env)) return { kind: 'folderEnv', ...scope };
  const tags = [...feature.tags, ...scenario.tags];
  if (tags.some((t) => tagName(t) === '@ignore')) return { kind: 'ignored' };
  if (env) {
    const only = tagValues(tags, '@env');
    if (only.length > 0 && !only.includes(env)) return { kind: 'envTag', envs: only };
    const not = tagValues(tags, '@envnot');
    if (not.includes(env)) return { kind: 'envNotTag', envs: not };
  }
  const filter = activeTagFilter(ctx).filter((t) => !/^~@ignore$/.test(t));
  if (!matchesTags(tags, filter)) return { kind: 'tags', filter };
  return null;
}

/** Escenarios que correrían en este contexto (opcionalmente solo de una feature o una línea). */
export function countRunnable(features: QaFeature[], ctx: RunContext, target?: { path: string; line?: number }): number {
  let n = 0;
  for (const f of features) {
    if (target && f.path !== target.path) continue;
    for (const s of f.scenarios) if ((!target?.line || s.line === target.line) && !skipReason(f, s, ctx)) n++;
  }
  return n;
}

/** `src/test/java/pagos/a.feature` → `classpath:pagos/a.feature` (con la raíz más larga que encaje). */
export function classpathOf(path: string, roots: string[]): string {
  const root = roots.filter((r) => path.startsWith(`${r}/`)).sort((a, b) => b.length - a.length)[0];
  return root ? `classpath:${path.slice(root.length + 1)}` : path;
}

export interface CommandInput {
  buildTool: QaCatalog['buildTool'];
  runner: QaRunner;
  env: string | null;
  /** Feature (y opcionalmente la línea de un escenario) a lanzar en lugar de las carpetas del runner. */
  target?: { path: string; line?: number };
  tags: string[];
  keepRunnerTags: boolean;
  classpathRoots: string[];
}

/**
 * Lo único que se acepta dentro de un argumento: letras, números y `_ . : / @ ~ , = -` (y el espacio
 * que separa `--tags`). Nada de comillas, `$`, `%`, `&`, `|`, `<`, `>`, `^`, `!` ni saltos de línea:
 * el argumento es igual de seguro en PowerShell, cmd, bash y zsh, y el agente puede lanzarlo sin
 * interpretar nada.
 */
const SAFE_ARG = /^[A-Za-z0-9_.:/@~,=-]+$/;
const isSafeArg = (v: string) => SAFE_ARG.test(v);

/**
 * Argumentos para lanzar un runner (sin el ejecutable ni comillas). Con Maven, `-Dtest`; con Gradle,
 * `--tests` (el `build.gradle` debe pasar `karate.env` y `karate.options` al test, como en la
 * plantilla de Karate). Lo que no sea seguro se descarta. `batch` añade `-B` (Maven sin colores ni
 * barras de descarga), útil cuando la salida se lee desde un programa.
 */
export function karateArgs(input: CommandInput, batch = false): { tool: 'maven' | 'gradle'; args: string[] } {
  const tool = input.buildTool === 'gradle' ? 'gradle' : 'maven';
  const cls = isSafeArg(input.runner.className) ? input.runner.className : null;
  const args = tool === 'gradle' ? ['test', ...(cls ? ['--tests', cls] : [])] : [...(batch ? ['-B'] : []), 'test', ...(cls ? [`-Dtest=${cls}`] : [])];
  if (input.env && !input.runner.fixedEnv && isSafeArg(input.env)) args.push(`-Dkarate.env=${input.env}`);
  const options: string[] = [];
  if (input.target) {
    const target = `${classpathOf(input.target.path, input.classpathRoots)}${input.target.line ? `:${input.target.line}` : ''}`;
    if (isSafeArg(target)) options.push(target);
  }
  if (input.tags.length > 0) {
    const filter = activeTagFilter({ runner: input.runner, tags: input.tags, keepRunnerTags: input.keepRunnerTags });
    for (const t of filter.filter(isSafeArg)) options.push(`--tags ${t}`);
  }
  if (options.length > 0) args.push(`-Dkarate.options=${options.join(' ')}`);
  return { tool, args };
}

/** El mismo lanzamiento como texto para pegar en una terminal (cada argumento entre comillas dobles). */
export function karateCommand(input: CommandInput): string {
  const { tool, args } = karateArgs(input);
  return [tool === 'gradle' ? './gradlew' : 'mvn', ...args.map((a) => (a === 'test' || a === '--tests' ? a : `"${a}"`))].join(' ');
}

/**
 * Propuesta de `envsByFolder` a partir del archivo de ambientes: si dentro de cada ambiente hay
 * claves (p. ej. aplicaciones) que se llaman igual que una carpeta de primer nivel de las pruebas,
 * esa carpeta funcionaría en los ambientes que tienen esa clave. Solo se PROPONE: la persona la
 * confirma copiándola a `munay-qa.json` (la coincidencia de nombres puede ser casual).
 */
export function suggestFolderEnvs(catalog: Pick<QaCatalog, 'envs' | 'features' | 'featuresRoot' | 'folderEnvs'>): Record<string, string[]> {
  const root = catalog.featuresRoot;
  const topFolders = new Set(
    catalog.features
      .map((f) => (root ? f.path.slice(root.length + 1) : f.path))
      .filter((rel) => rel.includes('/'))
      .map((rel) => rel.slice(0, rel.indexOf('/'))),
  );
  const out: Record<string, string[]> = {};
  const groups = new Set(catalog.envs.flatMap((e) => e.groups));
  for (const group of [...groups].sort()) {
    if (!topFolders.has(group)) continue;
    const folder = root ? `${root}/${group}` : group;
    if (catalog.folderEnvs[folder]) continue;
    const envs = catalog.envs.filter((e) => e.groups.includes(group)).map((e) => e.name);
    if (envs.length > 0 && envs.length < catalog.envs.length) out[folder] = envs;
  }
  return out;
}
