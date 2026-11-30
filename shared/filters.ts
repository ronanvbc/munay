import { PRIORITIES, PRIORITY_LABEL } from './logic';
import type { GroupData, Id, Priority, Project, ViewFilters } from './types';

export const EMPTY_FILTERS: ViewFilters = { groupId: null, assignee: 'todos', priority: 'todas', label: null, text: '' };

export type FilterKey = 'assignee' | 'priority' | 'label' | 'text';

export interface FilterContext {
  userName: (id: Id) => string;
}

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
  label: string;
  compareOptions: readonly string[];
  defaultCompareOption: string;
  isActive(f: ViewFilters): boolean;
  describe(f: ViewFilters, ctx: FilterContext): string | null;
  matches(project: Project, group: GroupData, f: ViewFilters, meId: Id): boolean;
  clear(f: ViewFilters): ViewFilters;
}

const isPriority = (v: unknown): v is Priority => typeof v === 'string' && (PRIORITIES as string[]).includes(v);

const assigneeField: FilterField = {
  key: 'assignee',
  label: 'Responsable',
  compareOptions: ['es', 'sin responsable', 'asignados a mí'],
  defaultCompareOption: 'es',
  isActive: (f) => f.assignee !== 'todos',
  describe: (f, ctx) => {
    if (f.assignee === 'todos') return null;
    if (f.assignee === 'yo') return 'Asignados a mí';
    if (f.assignee === 'sin') return 'Sin responsable';
    return ctx.userName(f.assignee);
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
  label: 'Prioridad',
  compareOptions: ['es'],
  defaultCompareOption: 'es',
  isActive: (f) => f.priority !== 'todas',
  describe: (f) => (f.priority === 'todas' ? null : PRIORITY_LABEL[f.priority]),
  matches: (p, _group, f) => f.priority === 'todas' || p.priority === f.priority,
  clear: (f) => ({ ...f, priority: 'todas' }),
};

const labelField: FilterField = {
  key: 'label',
  label: 'Etiqueta',
  compareOptions: ['es'],
  defaultCompareOption: 'es',
  isActive: (f) => f.label !== null && f.label.trim() !== '',
  describe: (f) => (f.label ? f.label : null),
  matches: (p, group, f) => {
    if (!f.label) return true;
    const wanted = f.label.trim().toLowerCase();
    return p.labelIds.some((id) => group.workspace.labels.find((l) => l.id === id)?.name.toLowerCase() === wanted);
  },
  clear: (f) => ({ ...f, label: null }),
};

const textField: FilterField = {
  key: 'text',
  label: 'Texto',
  compareOptions: ['contiene'],
  defaultCompareOption: 'contiene',
  isActive: (f) => f.text.trim() !== '',
  describe: (f) => {
    const q = f.text.trim();
    return q ? `«${q}»` : null;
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
  label: string;
  value: string;
}

/** Every filter doing work right now, ready to render as a chip or read out in a tooltip. */
export function activeFilters(f: ViewFilters, ctx: FilterContext): ActiveFilter[] {
  const out: ActiveFilter[] = [];
  for (const field of FILTER_FIELDS) {
    const value = field.isActive(f) ? field.describe(f, ctx) : null;
    if (value) out.push({ key: field.key, label: field.label, value });
  }
  return out;
}

export function clearFilter(f: ViewFilters, key: FilterKey): ViewFilters {
  const field = FILTER_FIELDS.find((x) => x.key === key);
  return field ? field.clear(f) : f;
}

export function describeFilters(f: ViewFilters, ctx: FilterContext): string {
  return activeFilters(f, ctx)
    .map((a) => `${a.label}: ${a.value}`)
    .join(' · ');
}

export const isFiltered = (f: ViewFilters) => FILTER_FIELDS.some((field) => field.isActive(f));
