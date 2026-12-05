import { PRIORITIES } from './logic';
import type { GroupData, Id, Priority, Project, ViewFilters } from './types';

export const EMPTY_FILTERS: ViewFilters = { groupId: null, assignee: 'todos', priority: 'todas', label: null, text: '' };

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
 * Adding a filter is a single entry here: matching, the active-chip list, the "clear" action and
 * normalisation all derive from the table, so the UI cannot disagree with the matching logic.
 * `compareOptions` documents the comparisons the property supports today; the first entry is the
 * default the filter bar exposes.
 */
interface FilterField {
  key: FilterKey;
  compareOptions: readonly string[];
  defaultCompareOption: string;
  isActive(f: ViewFilters): boolean;
  describe(f: ViewFilters): FilterValue | null;
  matches(project: Project, group: GroupData, f: ViewFilters, meId: Id): boolean;
  clear(f: ViewFilters): ViewFilters;
}

const isPriority = (v: unknown): v is Priority => typeof v === 'string' && (PRIORITIES as string[]).includes(v);

const assigneeField: FilterField = {
  key: 'assignee',
  compareOptions: ['is', 'unassigned', 'mine'],
  defaultCompareOption: 'is',
  isActive: (f) => f.assignee !== 'todos',
  describe: (f) => {
    if (f.assignee === 'todos') return null;
    if (f.assignee === 'yo') return { kind: 'mine' };
    if (f.assignee === 'sin') return { kind: 'unassigned' };
    return { kind: 'user', userId: f.assignee };
  },
  matches: (p, _group, f, meId) => {
    if (f.assignee === 'todos') return true;
    if (f.assignee === 'yo') return p.assigneeId === meId;
    if (f.assignee === 'sin') return p.assigneeId === null;
    return p.assigneeId === f.assignee;
  },
  clear: (f) => ({ ...f, assignee: 'todos' }),
};

const priorityField: FilterField = {
  key: 'priority',
  compareOptions: ['is'],
  defaultCompareOption: 'is',
  isActive: (f) => f.priority !== 'todas',
  describe: (f) => (f.priority === 'todas' ? null : { kind: 'priority', priority: f.priority }),
  matches: (p, _group, f) => f.priority === 'todas' || p.priority === f.priority,
  clear: (f) => ({ ...f, priority: 'todas' }),
};

const labelField: FilterField = {
  key: 'label',
  compareOptions: ['is'],
  defaultCompareOption: 'is',
  isActive: (f) => f.label !== null && f.label.trim() !== '',
  describe: (f) => (f.label ? { kind: 'label', name: f.label } : null),
  matches: (p, group, f) => {
    if (!f.label) return true;
    const wanted = f.label.trim().toLowerCase();
    return p.labelIds.some((id) => group.workspace.labels.find((l) => l.id === id)?.name.toLowerCase() === wanted);
  },
  clear: (f) => ({ ...f, label: null }),
};

const textField: FilterField = {
  key: 'text',
  compareOptions: ['contains'],
  defaultCompareOption: 'contains',
  isActive: (f) => f.text.trim() !== '',
  describe: (f) => {
    const q = f.text.trim();
    return q ? { kind: 'text', text: q } : null;
  },
  matches: (p, _group, f) => {
    const q = f.text.trim().toLowerCase();
    return !q || `${p.name} ${p.description}`.toLowerCase().includes(q);
  },
  clear: (f) => ({ ...f, text: '' }),
};

const FILTER_FIELDS: readonly FilterField[] = [assigneeField, priorityField, labelField, textField];

/**
 * Filter object made safe to persist and to compare: an unknown priority, an empty label and a
 * blank text all collapse to their "no filter" value. Applies on load and before saving a view,
 * so views written by older builds keep working.
 */
export function normalizeFilters(f: Partial<ViewFilters> | null | undefined): ViewFilters {
  const raw = f ?? {};
  const assignee = typeof raw.assignee === 'string' && raw.assignee.trim() ? raw.assignee.trim() : 'todos';
  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : null;
  return {
    groupId: raw.groupId ?? null,
    assignee,
    priority: isPriority(raw.priority) ? raw.priority : 'todas',
    label,
    text: typeof raw.text === 'string' ? raw.text.trim() : '',
  };
}

export function matchesProject(p: Project, group: GroupData, f: ViewFilters, meId: Id): boolean {
  if (f.groupId && f.groupId !== group.id) return false;
  return FILTER_FIELDS.every((field) => field.matches(p, group, f, meId));
}

export interface ActiveFilter {
  key: FilterKey;
  value: FilterValue;
}

/** Every filter doing work right now, ready to render as a chip or read out in a tooltip. */
export function activeFilters(f: ViewFilters): ActiveFilter[] {
  const out: ActiveFilter[] = [];
  for (const field of FILTER_FIELDS) {
    const value = field.isActive(f) ? field.describe(f) : null;
    if (value) out.push({ key: field.key, value });
  }
  return out;
}

export function clearFilter(f: ViewFilters, key: FilterKey): ViewFilters {
  const field = FILTER_FIELDS.find((x) => x.key === key);
  return field ? field.clear(f) : f;
}

export const isFiltered = (f: ViewFilters) => FILTER_FIELDS.some((field) => field.isActive(f));
