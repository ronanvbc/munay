import { PRIORITIES } from './logic';
import type { GroupData, Id, Priority, Project, User, ViewFilters } from './types';

export const EMPTY_FILTERS: ViewFilters = { groupId: null, assignees: [], priorities: [], labels: [], text: '' };

/** Valores especiales del filtro de responsable (el resto son ids de persona). */
export const ASSIGNEE_ME = 'yo';
export const ASSIGNEE_NONE = 'sin';

export type FilterKey = 'assignee' | 'priority' | 'label' | 'text';

/**
 * Valor de un filtro activo, sin redactar: la web lo convierte en texto en el idioma de cada persona
 * (src/lib/filterText.ts). Así este archivo sirve igual al servidor y a cualquier idioma.
 */
export type FilterValue =
  | { kind: 'mine' }
  | { kind: 'unassigned' }
  | { kind: 'user'; userId: Id }
  | { kind: 'priority'; priority: Priority }
  | { kind: 'label'; name: string }
  | { kind: 'text'; text: string };

/**
 * Declarative description of one filterable property.
 *
 * Adding a filter is a single entry here: matching, the active-filter list, the "clear" action and
 * normalisation all derive from the table, so the UI cannot disagree with the matching logic.
 * Multi-value filters match when the project has ANY of the chosen values; different filters
 * combine with AND. `compareOptions` documents the comparisons the property supports today.
 */
interface FilterField {
  key: FilterKey;
  compareOptions: readonly string[];
  isActive(f: ViewFilters): boolean;
  describe(f: ViewFilters): FilterValue[];
  matches(project: Project, group: GroupData, f: ViewFilters, meId: Id): boolean;
  clear(f: ViewFilters): ViewFilters;
}

const isPriority = (v: unknown): v is Priority => typeof v === 'string' && (PRIORITIES as string[]).includes(v);

const assigneeValue = (v: string): FilterValue =>
  v === ASSIGNEE_ME ? { kind: 'mine' } : v === ASSIGNEE_NONE ? { kind: 'unassigned' } : { kind: 'user', userId: v };

const assigneeRank = (v: string) => (v === ASSIGNEE_ME ? 0 : v === ASSIGNEE_NONE ? 1 : 2);

const assigneeField: FilterField = {
  key: 'assignee',
  compareOptions: ['isAnyOf'],
  isActive: (f) => f.assignees.length > 0,
  // «Asignados a mí» y «Sin responsable» primero, como en el selector; luego las personas.
  describe: (f) => [...f.assignees].sort((a, b) => assigneeRank(a) - assigneeRank(b)).map(assigneeValue),
  matches: (p, _group, f, meId) =>
    f.assignees.length === 0 ||
    f.assignees.some((v) => (v === ASSIGNEE_ME ? p.assigneeId === meId : v === ASSIGNEE_NONE ? p.assigneeId === null : p.assigneeId === v)),
  clear: (f) => ({ ...f, assignees: [] }),
};

const priorityField: FilterField = {
  key: 'priority',
  compareOptions: ['isAnyOf'],
  isActive: (f) => f.priorities.length > 0,
  describe: (f) => [...f.priorities].sort((a, b) => PRIORITIES.indexOf(a) - PRIORITIES.indexOf(b)).map((priority) => ({ kind: 'priority', priority })),
  matches: (p, _group, f) => f.priorities.length === 0 || f.priorities.includes(p.priority),
  clear: (f) => ({ ...f, priorities: [] }),
};

const labelField: FilterField = {
  key: 'label',
  compareOptions: ['isAnyOf'],
  isActive: (f) => f.labels.length > 0,
  describe: (f) => f.labels.map((name) => ({ kind: 'label', name })),
  matches: (p, group, f) => {
    if (f.labels.length === 0) return true;
    const wanted = new Set(f.labels.map((l) => l.toLowerCase()));
    return p.labelIds.some((id) => {
      const name = group.workspace.labels.find((l) => l.id === id)?.name;
      return name !== undefined && wanted.has(name.toLowerCase());
    });
  },
  clear: (f) => ({ ...f, labels: [] }),
};

const textField: FilterField = {
  key: 'text',
  compareOptions: ['contains'],
  isActive: (f) => f.text.trim() !== '',
  describe: (f) => {
    const q = f.text.trim();
    return q ? [{ kind: 'text', text: q }] : [];
  },
  matches: (p, _group, f) => {
    const q = f.text.trim().toLowerCase();
    return !q || `${p.name} ${p.description}`.toLowerCase().includes(q);
  },
  clear: (f) => ({ ...f, text: '' }),
};

const FILTER_FIELDS: readonly FilterField[] = [assigneeField, priorityField, labelField, textField];

/** Lista de textos sin vacíos ni repetidos y en orden estable (así dos filtros iguales se comparan iguales). */
function cleanList(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const out = new Set<string>();
  for (const v of list) if (typeof v === 'string' && v.trim()) out.add(v.trim());
  return [...out].sort();
}

/** Forma antigua (un solo valor por filtro) que pueden traer las vistas guardadas antes de la selección múltiple. */
interface LegacyFilters {
  assignee?: unknown;
  priority?: unknown;
  label?: unknown;
}

/**
 * Filter object made safe to persist and to compare: unknown priorities, empty labels, repeated
 * values and blank text are dropped, and lists are sorted. Applies on load and before saving a view,
 * so views written by older builds (one value per filter: `assignee: 'todos'`, `priority: 'alta'`,
 * `label: 'Bug'`) keep working. With `meId`, the viewer's own id becomes "assigned to me".
 */
export function normalizeFilters(f: (Partial<ViewFilters> & LegacyFilters) | null | undefined, meId?: Id): ViewFilters {
  const raw = f ?? {};
  const legacyAssignee = typeof raw.assignee === 'string' && raw.assignee.trim() !== 'todos' ? [raw.assignee] : [];
  const legacyPriority = isPriority(raw.priority) ? [raw.priority] : [];
  const legacyLabel = typeof raw.label === 'string' ? [raw.label] : [];
  const assignees = cleanList(raw.assignees ?? legacyAssignee).map((v) => (meId && v === meId ? ASSIGNEE_ME : v));
  return {
    groupId: raw.groupId ?? null,
    assignees: [...new Set(assignees)].sort(),
    priorities: cleanList(raw.priorities ?? legacyPriority).filter(isPriority),
    labels: cleanList(raw.labels ?? legacyLabel),
    text: typeof raw.text === 'string' ? raw.text.trim() : '',
  };
}

/**
 * Personas que ofrece el filtro de responsable. Nunca quien busca (para eso está «Asignados a mí»).
 * Un administrador ve a todas las personas activas de Munay, aunque no sean del grupo que mira, y a
 * las desactivadas que aún son responsables de algún proyecto visible. El resto ve a los miembros de
 * los grupos que mira y a los administradores.
 */
export function assigneeFilterPeople(users: User[], groups: GroupData[], me: User): User[] {
  const members = new Set(groups.flatMap((g) => g.memberIds));
  const assigned = new Set(groups.flatMap((g) => g.workspace.projects.map((p) => p.assigneeId)));
  return users
    .filter((u) => u.id !== me.id && (me.isAdmin ? u.active || assigned.has(u.id) : u.isAdmin || members.has(u.id)))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function matchesProject(p: Project, group: GroupData, f: ViewFilters, meId: Id): boolean {
  if (f.groupId && f.groupId !== group.id) return false;
  return FILTER_FIELDS.every((field) => field.matches(p, group, f, meId));
}

export interface ActiveFilter {
  key: FilterKey;
  values: FilterValue[];
}

/** Every filter doing work right now, with the values chosen in it, ready to read out. */
export function activeFilters(f: ViewFilters): ActiveFilter[] {
  const out: ActiveFilter[] = [];
  for (const field of FILTER_FIELDS) {
    if (field.isActive(f)) out.push({ key: field.key, values: field.describe(f) });
  }
  return out;
}

export function clearFilter(f: ViewFilters, key: FilterKey): ViewFilters {
  const field = FILTER_FIELDS.find((x) => x.key === key);
  return field ? field.clear(f) : f;
}

export const isFiltered = (f: ViewFilters) => FILTER_FIELDS.some((field) => field.isActive(f));
