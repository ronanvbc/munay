import type { QaConfigKey } from '../../../shared/qaAgent';

/** Una clave «base» (`db.password`) con sus variantes por ambiente (`qa.db.password`). */
export interface ConfigRow {
  base: string;
  /** La clave base, si existe en la plantilla o en el archivo. */
  key: QaConfigKey | null;
  overrides: { env: string; key: QaConfigKey }[];
  /** missing: obligatoria y sin valor · placeholder: con el valor de ejemplo · ok · optional: opcional sin valor. */
  status: 'missing' | 'placeholder' | 'ok' | 'optional';
}

export interface ConfigSection {
  name: string;
  rows: ConfigRow[];
  required: number;
  done: number;
}

/**
 * `qa.db.url` → ambiente `qa` y clave base `db.url`, si `qa` es un ambiente del proyecto Y el resto
 * se parece a las demás claves (existe tal cual, o empieza como alguna: `db.`). Lo segundo evita
 * confundir una app que se llama como un ambiente (`onboarding.tipo.doc` no es «tipo.doc en onboarding»).
 */
export function splitEnv(key: string, envs: string[], known: Set<string>): { env: string | null; base: string } {
  const i = key.indexOf('.');
  if (i <= 0 || !envs.includes(key.slice(0, i))) return { env: null, base: key };
  const rest = key.slice(i + 1);
  const head = `${rest.split('.')[0]}.`;
  const looksLikeKey = known.has(rest) || [...known].some((k) => k !== key && k.startsWith(head));
  return looksLikeKey ? { env: key.slice(0, i), base: rest } : { env: null, base: key };
}

/** Sección de una clave: su primer tramo (`gestisaf.username` → gestisaf; `API_URL` → API). */
const sectionOf = (base: string) => base.split(/[._]/)[0] || base;

/**
 * Agrupa las claves por sección y junta cada clave con sus variantes por ambiente (la convención
 * `<ambiente>.<clave>`, muy usada para tener una contraseña distinta por ambiente).
 */
export function groupConfig(keys: QaConfigKey[], envs: string[]): ConfigSection[] {
  const rows = new Map<string, ConfigRow>();
  const known = new Set(keys.map((k) => k.key));
  for (const k of keys) {
    const { env, base } = splitEnv(k.key, envs, known);
    const row = rows.get(base) ?? { base, key: null, overrides: [], status: 'optional' as const };
    if (env) row.overrides.push({ env, key: k });
    else row.key = k;
    rows.set(base, row);
  }
  // Cada clave en el sitio de su plantilla (no donde apareció antes una variante suya).
  const position = new Map(keys.map((k, i) => [k.key, i]));
  const at = (row: ConfigRow) => position.get(row.key?.key ?? row.overrides[0]?.key.key ?? '') ?? 0;
  const sections = new Map<string, ConfigSection>();
  for (const row of [...rows.values()].sort((a, b) => at(a) - at(b))) {
    const anySet = (row.key?.set ?? false) || row.overrides.some((o) => o.key.set);
    const required = row.key?.inTemplate === true && !row.key.optional;
    row.status = !anySet ? (required ? 'missing' : 'optional') : row.key?.placeholder ? 'placeholder' : 'ok';
    const name = sectionOf(row.base);
    const section = sections.get(name) ?? { name, rows: [], required: 0, done: 0 };
    section.rows.push(row);
    if (required) {
      section.required++;
      if (row.status === 'ok') section.done++;
    }
    sections.set(name, section);
  }
  return [...sections.values()];
}
