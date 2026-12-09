/**
 * Direcciones legibles de Munay, compartidas por cliente y servidor.
 *
 *   /inbox · /mis-tareas · /proyectos · /agente · /vistas · /miembros · /admin
 *   /grupo/GEN                      tablero de proyectos del grupo (GEN = clave del grupo)
 *   /grupo/GEN/tareas               todas las tareas del grupo
 *   /proyecto/portal-web-1a2b3c4d5e6f   nombre legible + 12 caracteres del id (único)
 *   /proyecto/portal-web-1a2b3c4d5e6f/issues   pestaña abierta (actividades, issues o historial)
 *   /issue/GEN-12/corregir-login    clave del grupo + número; el título es decorativo
 *   /vista/urgentes-9f8e7d6c5b4a
 *   /automatizacion-qa                         repositorios de pruebas automatizadas
 *   /automatizacion-qa/pruebas-api-1a2b3c4d5e6f   un repositorio (nombre legible + 12 caracteres del id)
 *
 * La URL nunca da acceso: solo nombra algo. Quién puede verlo lo decide el servidor.
 */

export type PathRoute =
  | { page: 'inbox' | 'mis-tareas' | 'proyectos' | 'agente' | 'vistas' | 'miembros' | 'admin' | 'automatizacion-qa' }
  | { page: 'qa-repo'; short: string }
  | { page: 'grupo'; key: string; tab: 'proyectos' | 'tareas' }
  | { page: 'proyecto'; short: string; tab?: ProjectTab }
  | { page: 'issue'; key: string; number: number }
  /** Enlaces antiguos o internos que usan el id completo. */
  | { page: 'issue-id'; id: string }
  | { page: 'vista'; short: string }
  | { page: 'desconocida' };

/** Pestañas del proyecto con dirección propia; «Descripción» es la dirección sin pestaña. */
export const PROJECT_TABS = ['actividades', 'issues', 'historial'] as const;
export type ProjectTab = (typeof PROJECT_TABS)[number];
const isProjectTab = (s: string | undefined): s is ProjectTab => (PROJECT_TABS as readonly (string | undefined)[]).includes(s);

const STATIC = new Set(['inbox', 'mis-tareas', 'proyectos', 'agente', 'vistas', 'miembros', 'admin', 'automatizacion-qa']);

/** «Corregir el inicio de sesión» → «corregir-el-inicio-de-sesion». */
export function slugify(s: string, fallback = 'sin-titulo'): string {
  return (
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/g, '') || fallback
  );
}

/** Parte corta y estable del id que va en la URL (12 caracteres de un UUID bastan para no repetirse). */
export const shortId = (id: string) =>
  id
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 12)
    .toLowerCase();

const ISSUE_REF = /^([A-Za-z][A-Za-z0-9]{0,9})-(\d{1,7})$/;

export function parsePath(pathname: string): PathRoute {
  let parts: string[];
  try {
    parts = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return { page: 'desconocida' };
  }
  const [a, b, c] = parts;
  if (!a) return { page: 'inbox' };
  if (STATIC.has(a) && !b) return { page: a as 'inbox' };
  if (a === 'grupo' && b) {
    if (!c) return { page: 'grupo', key: b, tab: 'proyectos' };
    if (c === 'tareas') return { page: 'grupo', key: b, tab: 'tareas' };
  }
  if (a === 'proyecto' && b) {
    const short = b.split('-').pop()!.toLowerCase();
    return isProjectTab(c) ? { page: 'proyecto', short, tab: c } : { page: 'proyecto', short };
  }
  if (a === 'vista' && b) return { page: 'vista', short: b.split('-').pop()!.toLowerCase() };
  if (a === 'automatizacion-qa' && b && !c) return { page: 'qa-repo', short: b.split('-').pop()!.toLowerCase() };
  if (a === 'issue' && b) {
    const m = ISSUE_REF.exec(b);
    return m ? { page: 'issue', key: m[1].toUpperCase(), number: Number(m[2]) } : { page: 'issue-id', id: b };
  }
  return { page: 'desconocida' };
}

export const KEY_PATTERN = /^[A-Z][A-Z0-9]{1,5}$/;

/**
 * Clave corta de un grupo a partir de su nombre, sin repetir las existentes:
 * «General» → GEN, «Quality Assurance» → QA, «DEV - Pagos» → DP.
 */
export function groupKeyFrom(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((k) => k.toUpperCase()));
  const words = slugify(name, 'grupo')
    .split('-')
    .filter((w) => /^[a-z]/.test(w));
  const initials = words
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 4);
  const base = (initials.length >= 2 ? initials : (words[0] ?? 'grp').slice(0, 3).toUpperCase()).replace(/[^A-Z0-9]/g, '') || 'GRP';
  const root = base.length >= 2 ? base : `${base}X`;
  if (!used.has(root)) return root;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${root.slice(0, 5)}${i}`.slice(0, 6);
    if (!used.has(candidate)) return candidate;
  }
  return root;
}
