import { QA_CATALOG_LIMITS } from '../shared/qaAgent';

/**
 * `munay-qa.json`: archivo OPCIONAL en la raíz del repositorio para completar lo que no se detecta.
 * Las claves van en inglés (es un formato para equipos de cualquier país):
 *
 *   {
 *     "featuresRoot": "src/test/java",            carpeta desde la que se muestra el árbol
 *     "envs": ["dev", "qa", "staging"],           entornos con los que se ejecuta (karate.env)
 *     "defaultEnv": "qa",
 *     "exclude": ["src/test/java/legacy"],        carpetas que no se listan
 *     "labels": { "src/test/java/billing": "Facturación" },   nombres visibles de carpetas
 *     "envsByFolder": { "src/test/java/billing": ["dev", "qa"] }   en qué ambientes funciona cada carpeta
 *   }
 */
export interface Manifest {
  featuresRoot?: string;
  envs?: string[];
  defaultEnv?: string;
  exclude?: string[];
  labels?: Record<string, string>;
  envsByFolder?: Record<string, string[]>;
}

const KEYS = new Set(['$schema', 'featuresRoot', 'envs', 'defaultEnv', 'exclude', 'labels', 'envsByFolder']);
const ENV = /^[A-Za-z0-9_.-]{1,40}$/;
/** Ruta relativa con `/`, sin salir del repositorio. */
const relPath = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.length > 0 &&
  v.length <= QA_CATALOG_LIMITS.path &&
  !v.startsWith('/') &&
  !/^[A-Za-z]:/.test(v) &&
  !v.split('/').includes('..') &&
  !v.includes('\\');
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= QA_CATALOG_LIMITS.text;

/** Lee y comprueba `munay-qa.json`. Un archivo mal escrito se ignora entero (con un aviso), nunca a medias. */
export function readManifest(raw: string | null): { ok: true; value: Manifest } | { ok: false } {
  if (raw === null) return { ok: false };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return { ok: false };
  const d = data as Record<string, unknown>;
  if (Object.keys(d).some((k) => !KEYS.has(k))) return { ok: false };
  const out: Manifest = {};
  if (d.featuresRoot !== undefined) {
    if (!relPath(d.featuresRoot)) return { ok: false };
    out.featuresRoot = d.featuresRoot.replace(/\/+$/, '');
  }
  if (d.envs !== undefined) {
    if (!Array.isArray(d.envs) || d.envs.length > QA_CATALOG_LIMITS.envs || !d.envs.every((e) => typeof e === 'string' && ENV.test(e))) return { ok: false };
    out.envs = [...new Set(d.envs as string[])];
  }
  if (d.defaultEnv !== undefined) {
    if (typeof d.defaultEnv !== 'string' || !ENV.test(d.defaultEnv)) return { ok: false };
    out.defaultEnv = d.defaultEnv;
  }
  if (d.exclude !== undefined) {
    if (!Array.isArray(d.exclude) || d.exclude.length > 200 || !d.exclude.every(relPath)) return { ok: false };
    out.exclude = d.exclude as string[];
  }
  if (d.labels !== undefined) {
    if (typeof d.labels !== 'object' || d.labels === null || Array.isArray(d.labels)) return { ok: false };
    const entries = Object.entries(d.labels as Record<string, unknown>);
    if (entries.length > 500 || !entries.every(([k, v]) => relPath(k) && text(v))) return { ok: false };
    out.labels = Object.fromEntries(entries.map(([k, v]) => [k.replace(/\/+$/, ''), (v as string).trim()]));
  }
  if (d.envsByFolder !== undefined) {
    if (typeof d.envsByFolder !== 'object' || d.envsByFolder === null || Array.isArray(d.envsByFolder)) return { ok: false };
    const entries = Object.entries(d.envsByFolder as Record<string, unknown>);
    const envList = (v: unknown) => Array.isArray(v) && v.length <= QA_CATALOG_LIMITS.envs && v.every((e) => typeof e === 'string' && ENV.test(e));
    if (entries.length > 500 || !entries.every(([k, v]) => relPath(k) && envList(v))) return { ok: false };
    out.envsByFolder = Object.fromEntries(entries.map(([k, v]) => [k.replace(/\/+$/, ''), [...new Set(v as string[])]]));
  }
  return { ok: true, value: out };
}
