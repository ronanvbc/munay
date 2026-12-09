/**
 * Agente local de Automatización QA (`munay-qa`): lo que comparten la web y el agente.
 *
 * El agente es un programa pequeño que cada persona ejecuta en su equipo. Solo escucha en
 * 127.0.0.1, solo atiende a la web de Munay desde la que se configuró y solo con un token que se
 * obtiene con un código de enlace de un solo uso. Lee las carpetas de pruebas de la persona y
 * devuelve un catálogo (carpetas, features, escenarios, tags, runners y entornos): nunca el
 * contenido de los archivos ni credenciales. El catálogo va directo del agente al navegador; el
 * servidor de Munay no lo ve ni lo guarda.
 */
import type { QaFramework } from './qa';

/** Versión del protocolo web ↔ agente. Se sube solo si cambia la forma de las peticiones o respuestas. */
export const QA_AGENT_PROTOCOL = 1;

/** Puerto por defecto del agente (la persona puede usar otro con --puerto y decírselo a la web). */
export const QA_AGENT_DEFAULT_PORT = 47821;

/** Código de enlace que muestra el agente: 6 caracteres sin los que se confunden (0/O, 1/I/L). */
export const QA_PAIRING_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const normalizePairingCode = (raw: string) => raw.trim().toUpperCase().replace(/\s+/g, '').replace('-', '');

/** Ids que el agente acepta como repositorio (los de Munay son UUID). */
export const QA_AGENT_REPO_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Límites del catálogo: protegen al navegador de un repositorio gigante o de un agente que no es el nuestro. */
export const QA_CATALOG_LIMITS = {
  files: 20_000,
  features: 5_000,
  scenariosPerFeature: 2_000,
  tagsPerItem: 50,
  text: 300,
  path: 400,
  runners: 2_000,
  envs: 100,
  warnings: 200,
} as const;

/** Respuesta de `GET /v1/estado`: no necesita token (sirve para saber si el agente está encendido). */
export interface QaAgentStatus {
  agent: 'munay-qa';
  protocol: number;
  /** SHA-256 del propio archivo del agente: la web lo compara con el que ofrece el servidor. */
  sha256: string;
  /** Versión de Node con la que corre. */
  node: string;
  /** El token enviado (si se envió) es válido. */
  paired: boolean;
}

/** Lo que el servidor dice del agente que ofrece para descargar (`GET /api/qa/agent/info`). */
export interface QaAgentDownloadInfo {
  available: boolean;
  sha256: string | null;
  protocol: number;
}

export interface QaScenario {
  name: string;
  /** Línea en el archivo (1 = primera). */
  line: number;
  tags: string[];
  /** `Scenario Outline` (se ejecuta una vez por fila de Examples). */
  outline: boolean;
}

export interface QaFeature {
  /** Ruta relativa a la raíz del repositorio, con `/`. */
  path: string;
  name: string;
  tags: string[];
  scenarios: QaScenario[];
}

export interface QaRunner {
  /** `paquete.Clase` (Java) tal como se pasaría a `-Dtest=`. */
  className: string;
  path: string;
  /** Carpetas o features que lanza, como rutas del repositorio (`Runner.path(...)`, `Karate.run(...)`). */
  paths: string[];
  /** Ambiente que usa si no se indica otro (`karateEnv(System.getProperty("karate.env", "x"))`). */
  defaultEnv: string | null;
  /** El runner fija el ambiente (`karateEnv("x")`): `-Dkarate.env` no lo cambia. */
  fixedEnv: boolean;
  /** Filtro de tags del runner (`.tags("~@ignore", "~@escritura")`): cada elemento se cumple a la vez. */
  tags: string[];
}

/**
 * De dónde salió un entorno: `karate-config-<env>.js`, `karate-config.js`, un archivo de ambientes
 * que lee `karate-config.js` (YAML o JSON indexado por el ambiente) o `munay-qa.json`.
 */
export type QaEnvSource = 'config-file' | 'karate-config' | 'env-file' | 'manifest';
const QA_ENV_SOURCES: readonly QaEnvSource[] = ['config-file', 'karate-config', 'env-file', 'manifest'];

export interface QaEnv {
  name: string;
  sources: QaEnvSource[];
  /** Claves dentro del bloque del ambiente en el archivo de ambientes (p. ej. las aplicaciones). Solo nombres. */
  groups: string[];
}

/** Avisos con código: la web los redacta en el idioma de cada persona. */
const QA_WARNING_CODES = [
  'noFeatures',
  'noKarateConfig',
  'noBuildTool',
  'noKarateDependency',
  'noEnvs',
  'manifestInvalid',
  'tooManyFiles',
  'fileTooLarge',
  'unreadable',
] as const;
type QaWarningCode = (typeof QA_WARNING_CODES)[number];

export interface QaWarning {
  code: QaWarningCode;
  /** Archivo al que se refiere, si aplica. */
  path?: string;
}

export interface QaCatalog {
  framework: QaFramework;
  /** Carpeta local (tal como la escribió la persona); solo la ve ella. */
  folder: string;
  buildTool: 'maven' | 'gradle' | null;
  /** Carpeta común a todas las features (p. ej. `src/test/java`): el árbol se muestra desde ahí. */
  featuresRoot: string;
  features: QaFeature[];
  runners: QaRunner[];
  envs: QaEnv[];
  defaultEnv: string | null;
  /** Nombres visibles para carpetas (de `munay-qa.json`). */
  labels: Record<string, string>;
  /** Ambientes en los que funciona cada carpeta (`envsByFolder` de `munay-qa.json`). */
  folderEnvs: Record<string, string[]>;
  /** Archivo de ambientes del que salieron entornos (p. ej. `src/test/java/environments.yaml`). */
  envFile: string | null;
  /** Raíces del classpath detectadas (`src/test/java`, `src/test/resources`…): sirven para armar `classpath:`. */
  classpathRoots: string[];
  warnings: QaWarning[];
  scannedAt: number;
}

// ---------- Comprobación del catálogo en la web (no se confía ni en el propio agente) ----------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);
const list = <T>(v: unknown, max: number, item: (x: unknown) => T | null): T[] | null => {
  if (!Array.isArray(v) || v.length > max) return null;
  const out: T[] = [];
  for (const x of v) {
    const parsed = item(x);
    if (parsed === null) return null;
    out.push(parsed);
  }
  return out;
};
const tags = (v: unknown) => list(v, QA_CATALOG_LIMITS.tagsPerItem, (x) => str(x, QA_CATALOG_LIMITS.text));

/** Devuelve el catálogo si tiene exactamente la forma esperada y respeta los límites; si no, null. */
export function parseQaCatalog(raw: unknown): QaCatalog | null {
  if (!isObj(raw)) return null;
  const L = QA_CATALOG_LIMITS;
  const features = list(raw.features, L.features, (f) => {
    if (!isObj(f)) return null;
    const path = str(f.path, L.path);
    const name = str(f.name, L.text);
    const ftags = tags(f.tags);
    const scenarios = list(f.scenarios, L.scenariosPerFeature, (s) => {
      if (!isObj(s)) return null;
      const sname = str(s.name, L.text);
      const stags = tags(s.tags);
      if (sname === null || stags === null || !Number.isInteger(s.line) || typeof s.outline !== 'boolean') return null;
      return { name: sname, line: s.line as number, tags: stags, outline: s.outline };
    });
    return path === null || name === null || ftags === null || scenarios === null ? null : { path, name, tags: ftags, scenarios };
  });
  // Los campos añadidos después (runners con paths, ambientes con groups…) son opcionales al leer:
  // un agente algo más antiguo sigue funcionando, solo con menos detalle.
  const paths = (v: unknown) => (v === undefined ? [] : list(v, 50, (x) => str(x, L.path)));
  const runners = list(raw.runners, L.runners, (r) => {
    if (!isObj(r)) return null;
    const className = str(r.className, L.text);
    const path = str(r.path, L.path);
    const rpaths = paths(r.paths);
    const rtags = r.tags === undefined ? [] : tags(r.tags);
    const defaultEnv = r.defaultEnv === undefined || r.defaultEnv === null ? null : str(r.defaultEnv, L.text);
    if (className === null || path === null || rpaths === null || rtags === null) return null;
    if (r.defaultEnv !== undefined && r.defaultEnv !== null && defaultEnv === null) return null;
    return { className, path, paths: rpaths, defaultEnv, fixedEnv: r.fixedEnv === true, tags: rtags };
  });
  const envs = list(raw.envs, L.envs, (e) => {
    if (!isObj(e)) return null;
    const name = str(e.name, L.text);
    const sources = list(e.sources, QA_ENV_SOURCES.length, (s) => (QA_ENV_SOURCES.includes(s as QaEnvSource) ? (s as QaEnvSource) : null));
    const groups = e.groups === undefined ? [] : list(e.groups, 100, (x) => str(x, L.text));
    return name === null || sources === null || groups === null ? null : { name, sources, groups };
  });
  const folderEnvs: Record<string, string[]> = {};
  if (raw.folderEnvs !== undefined) {
    if (!isObj(raw.folderEnvs)) return null;
    for (const [k, v] of Object.entries(raw.folderEnvs).slice(0, 500)) {
      const names = list(v, L.envs, (x) => str(x, L.text));
      if (str(k, L.path) === null || names === null) return null;
      folderEnvs[k] = names;
    }
  }
  const envFile = raw.envFile === undefined || raw.envFile === null ? null : str(raw.envFile, L.path);
  const classpathRoots = raw.classpathRoots === undefined ? [] : paths(raw.classpathRoots);
  if ((raw.envFile !== undefined && raw.envFile !== null && envFile === null) || classpathRoots === null) return null;
  const warnings = list(raw.warnings, L.warnings, (w) => {
    if (!isObj(w) || !(QA_WARNING_CODES as readonly unknown[]).includes(w.code)) return null;
    if (w.path !== undefined && str(w.path, L.path) === null) return null;
    return w.path === undefined ? { code: w.code as QaWarningCode } : { code: w.code as QaWarningCode, path: w.path as string };
  });
  const labels: Record<string, string> = {};
  if (!isObj(raw.labels)) return null;
  for (const [k, v] of Object.entries(raw.labels).slice(0, 500)) {
    if (str(k, L.path) === null || str(v, L.text) === null) return null;
    labels[k] = v as string;
  }
  const folder = str(raw.folder, 1000);
  const featuresRoot = str(raw.featuresRoot, L.path);
  const defaultEnv = raw.defaultEnv === null ? null : str(raw.defaultEnv, L.text);
  const buildTool = raw.buildTool === 'maven' || raw.buildTool === 'gradle' ? raw.buildTool : raw.buildTool === null ? null : undefined;
  if (
    features === null ||
    runners === null ||
    envs === null ||
    warnings === null ||
    folder === null ||
    featuresRoot === null ||
    (raw.defaultEnv !== null && defaultEnv === null) ||
    buildTool === undefined ||
    (raw.framework !== 'karate' && raw.framework !== 'playwright') ||
    typeof raw.scannedAt !== 'number'
  )
    return null;
  return {
    framework: raw.framework,
    folder,
    buildTool,
    featuresRoot,
    features,
    runners,
    envs,
    defaultEnv,
    labels,
    folderEnvs,
    envFile,
    classpathRoots,
    warnings,
    scannedAt: raw.scannedAt,
  };
}

// ---------- Configuración local (p. ej. `local.properties`) ----------

/** Una clave del archivo de configuración local. Los valores secretos NUNCA viajan: solo si están puestos. */
export interface QaConfigKey {
  key: string;
  /** Comentario que la precede en la plantilla (`local.properties.example`). */
  description: string;
  /** En la plantilla está comentada (`# clave=`): no es obligatoria. */
  optional: boolean;
  /** Parece una contraseña, token o clave: se escribe pero no se lee. */
  secret: boolean;
  /** Tiene un valor en el archivo. */
  set: boolean;
  /** Su valor es el mismo de la plantilla (sin completar de verdad). */
  placeholder: boolean;
  /** Valor actual, solo si NO es secreta. */
  value: string | null;
  inTemplate: boolean;
}

/** `ignored`: git lo ignora (se puede escribir). `noGit`: no es un repositorio git. */
export type QaGitStatus = 'ignored' | 'notIgnored' | 'noGit' | 'unknown';

export interface QaConfigFile {
  /** Ruta relativa del archivo (`local.properties`). */
  path: string;
  /** Plantilla de la que salen las claves (`local.properties.example`). */
  template: string;
  format: 'properties' | 'env';
  exists: boolean;
  git: QaGitStatus;
  keys: QaConfigKey[];
  /** Carpeta vinculada antes, que sí tiene este archivo (para copiarlo). */
  copyFrom: string | null;
}

export interface QaLocalConfig {
  files: QaConfigFile[];
}

export const QA_CONFIG_LIMITS = { files: 10, keys: 500, value: 2000, key: 200 } as const;
/** Nombre de clave que se acepta escribir (Java properties y .env). */
export const QA_CONFIG_KEY = /^[A-Za-z_][A-Za-z0-9_.-]{0,199}$/;

/** Comprueba la respuesta del agente antes de mostrarla (forma y límites). */
export function parseQaLocalConfig(raw: unknown): QaLocalConfig | null {
  if (!isObj(raw)) return null;
  const L = QA_CATALOG_LIMITS;
  const files = list(raw.files, QA_CONFIG_LIMITS.files, (f): QaConfigFile | null => {
    if (!isObj(f)) return null;
    const path = str(f.path, L.path);
    const template = str(f.template, L.path);
    const copyFrom = f.copyFrom === null ? null : str(f.copyFrom, 1000);
    const git: QaGitStatus | null = f.git === 'ignored' || f.git === 'notIgnored' || f.git === 'noGit' || f.git === 'unknown' ? f.git : null;
    const keys = list(f.keys, QA_CONFIG_LIMITS.keys, (k) => {
      if (!isObj(k) || typeof k.key !== 'string' || !QA_CONFIG_KEY.test(k.key)) return null;
      const description = str(k.description, 1000);
      const value = k.value === null ? null : str(k.value, QA_CONFIG_LIMITS.value);
      const flags = [k.optional, k.secret, k.set, k.placeholder, k.inTemplate];
      if (description === null || (k.value !== null && value === null) || flags.some((x) => typeof x !== 'boolean')) return null;
      // Una clave secreta con valor sería un agente que no es el nuestro: se rechaza todo.
      if (k.secret === true && value !== null) return null;
      return {
        key: k.key,
        description,
        optional: k.optional as boolean,
        secret: k.secret as boolean,
        set: k.set as boolean,
        placeholder: k.placeholder as boolean,
        value,
        inTemplate: k.inTemplate as boolean,
      };
    });
    if (path === null || template === null || git === null || keys === null || (f.copyFrom !== null && copyFrom === null)) return null;
    if ((f.format !== 'properties' && f.format !== 'env') || typeof f.exists !== 'boolean') return null;
    return { path, template, format: f.format, exists: f.exists, git, keys, copyFrom };
  });
  return files === null ? null : { files };
}

// ---------- Ejecución (Fase 3) ----------

/**
 * Lo que la web pide ejecutar. Nunca un comando: el agente comprueba cada dato contra su propio
 * catálogo (el runner existe, el ambiente existe, la feature y la línea existen, los tags son tags)
 * y arma él mismo los argumentos.
 */
export interface QaRunRequest {
  runner: string;
  env: string | null;
  target: { path: string; line?: number } | null;
  tags: string[];
  keepRunnerTags: boolean;
}

type QaRunStatus = 'running' | 'passed' | 'failed' | 'error' | 'stopped';

export interface QaRunSummary {
  features: number | null;
  scenarios: number | null;
  passed: number | null;
  failed: number | null;
  build: 'success' | 'failure' | null;
}

export interface QaRunState {
  id: string;
  repoId: string;
  /** El comando tal como se lanzó (para mostrarlo y poder repetirlo a mano). */
  command: string;
  request: QaRunRequest;
  status: QaRunStatus;
  startedAt: number;
  endedAt: number | null;
  exitCode: number | null;
  summary: QaRunSummary;
  /** Líneas de «failed features» de Karate (qué falló y por qué). */
  failures: string[];
  /** Hay un reporte HTML de esta ejecución que el agente puede abrir. */
  report: boolean;
}

/** `GET /v1/ejecucion?desde=N`: la última ejecución y sus líneas de salida desde la N. */
export interface QaRunLog {
  run: QaRunState | null;
  /** Número de la primera línea devuelta (las más antiguas se descartan si la salida es enorme). */
  first: number;
  lines: string[];
  /** Número para la siguiente petición. */
  next: number;
}

export const QA_RUN_LIMITS = { lineLength: 4000, keptLines: 20_000, pageLines: 2000, failures: 50, tags: 20 } as const;
export const QA_RUN_TAG = /^~?@[A-Za-z0-9_.:=-]{1,100}(,~?@[A-Za-z0-9_.:=-]{1,100})*$/;

const RUN_STATUSES: readonly QaRunStatus[] = ['running', 'passed', 'failed', 'error', 'stopped'];
const num = (v: unknown): number | null | undefined => (v === null ? null : Number.isInteger(v) && (v as number) >= 0 ? (v as number) : undefined);

/** Comprueba la respuesta de `/v1/ejecucion` antes de mostrarla. */
export function parseQaRunLog(raw: unknown): QaRunLog | null {
  if (!isObj(raw) || !Number.isInteger(raw.first) || !Number.isInteger(raw.next)) return null;
  const lines = list(raw.lines, QA_RUN_LIMITS.pageLines, (l) => str(l, QA_RUN_LIMITS.lineLength));
  if (lines === null) return null;
  if (raw.run === null) return { run: null, first: raw.first as number, lines, next: raw.next as number };
  const r = raw.run;
  if (!isObj(r) || !isObj(r.summary) || !isObj(r.request)) return null;
  const s = r.summary;
  const summary = { features: num(s.features), scenarios: num(s.scenarios), passed: num(s.passed), failed: num(s.failed) };
  if (Object.values(summary).some((v) => v === undefined)) return null;
  const build = s.build === 'success' || s.build === 'failure' ? s.build : s.build === null ? null : undefined;
  const q = r.request;
  const target = q.target === null ? null : isObj(q.target) && str(q.target.path, QA_CATALOG_LIMITS.path) !== null ? q.target : undefined;
  const qtags = list(q.tags, QA_RUN_LIMITS.tags, (x) => str(x, 400));
  const failures = list(r.failures, QA_RUN_LIMITS.failures, (x) => str(x, QA_RUN_LIMITS.lineLength));
  const endedAt = num(r.endedAt);
  const exitCode = r.exitCode === null ? null : Number.isInteger(r.exitCode) ? (r.exitCode as number) : undefined;
  if (
    build === undefined ||
    target === undefined ||
    qtags === null ||
    failures === null ||
    endedAt === undefined ||
    exitCode === undefined ||
    str(r.id, 100) === null ||
    str(r.repoId, 100) === null ||
    str(r.command, 4000) === null ||
    str(q.runner, QA_CATALOG_LIMITS.text) === null ||
    (q.env !== null && str(q.env, QA_CATALOG_LIMITS.text) === null) ||
    !RUN_STATUSES.includes(r.status as QaRunStatus) ||
    typeof r.startedAt !== 'number' ||
    typeof r.report !== 'boolean' ||
    typeof q.keepRunnerTags !== 'boolean'
  )
    return null;
  const line = target && Number.isInteger(target.line) ? (target.line as number) : undefined;
  return {
    run: {
      id: r.id as string,
      repoId: r.repoId as string,
      command: r.command as string,
      request: {
        runner: q.runner as string,
        env: (q.env as string | null) ?? null,
        target: target ? { path: target.path as string, ...(line ? { line } : {}) } : null,
        tags: qtags,
        keepRunnerTags: q.keepRunnerTags,
      },
      status: r.status as QaRunStatus,
      startedAt: r.startedAt,
      endedAt,
      exitCode,
      summary: { ...(summary as Omit<QaRunSummary, 'build'>), build },
      failures,
      report: r.report,
    },
    first: raw.first as number,
    lines,
    next: raw.next as number,
  };
}

/** Códigos de error que devuelve el agente (`{ code }`); la web los traduce. */
export const QA_AGENT_ERRORS = [
  'badOrigin',
  'badHost',
  'unauthorized',
  'badCode',
  'codeExpired',
  'tooManyAttempts',
  'badRequest',
  'notFound',
  'folderInvalid',
  'folderNotProject',
  'frameworkNotReady',
  'notLinked',
  'configNotFound',
  'configNotIgnored',
  'invalidKey',
  'runInProgress',
  'toolNotFound',
  'invalidRun',
  'noRun',
  'noReport',
] as const;
export type QaAgentErrorCode = (typeof QA_AGENT_ERRORS)[number];
