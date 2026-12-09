import { CircleUserRound, LayoutGrid, List, Search, Tag, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ASSIGNEE_ME, ASSIGNEE_NONE, EMPTY_FILTERS, activeFilters, assigneeFilterPeople, clearFilter, isFiltered, type FilterKey } from '../../shared/filters';
import { PRIORITIES } from '../../shared/logic';
import type { GroupData, Priority, SavedView, ViewFilters } from '../../shared/types';
import { filterFieldText, filterValuesText } from '../lib/filterText';
import { useStore } from '../lib/store';
import { Avatar, Picker, PriorityIcon, TriggerText } from './ui';

interface Props {
  filters: ViewFilters;
  onChange: (f: ViewFilters) => void;
  groups: GroupData[];
  layout: SavedView['layout'];
  onLayout?: (l: SavedView['layout']) => void;
}

/** Lista elegida en un selector múltiple, sin repetidos y en orden estable (la vista guardada compara por JSON). */
const sorted = <T extends string>(v: string | string[]) => [...new Set(Array.isArray(v) ? v : [v])].sort() as T[];

export function FilterBar({ filters, onChange, groups, layout, onLayout }: Props) {
  const { t } = useTranslation(['components', 'common']);
  const { data, me } = useStore();
  const set = (patch: Partial<ViewFilters>) => onChange({ ...filters, ...patch });
  const people = assigneeFilterPeople(data.users, groups, me);
  const labelColors = new Map<string, string>();
  for (const l of groups.flatMap((g) => g.workspace.labels)) if (!labelColors.has(l.name)) labelColors.set(l.name, l.color);
  const labelNames = [...labelColors.keys()].sort((a, b) => a.localeCompare(b));
  const userName = (id: string) => data.users.find((u) => u.id === id)?.name;
  const active = new Map(activeFilters(filters).map((a) => [a.key, a.values]));
  // Una vista antigua puede traer el id propio: se muestra como «Asignados a mí».
  const assignees = filters.assignees.map((v) => (v === me.id ? ASSIGNEE_ME : v));

  /** Texto del botón: el nombre del filtro, el único valor elegido, o el nombre con el número de valores. */
  const summary = (key: FilterKey, icon: ReactNode) => {
    const field = filterFieldText(key);
    const values = active.get(key) ?? [];
    const full = values.length ? filterValuesText(values, userName) : undefined;
    return (
      <TriggerText>
        <span className="filter-trigger-label" title={full}>
          {icon} {values.length === 1 ? full : field}
          {values.length > 1 && <span className="filter-count">{values.length}</span>}
        </span>
      </TriggerText>
    );
  };

  /** Selector con su botón «×» pegado cuando el filtro está activo. */
  const pill = (key: FilterKey, picker: ReactNode) => (
    <span className={`filter-pill${active.has(key) ? ' filter-pill-on' : ''}`}>
      {picker}
      {active.has(key) && (
        <button
          type="button"
          className="filter-pill-clear"
          aria-label={t(($) => $.filters.remove, { field: filterFieldText(key) })}
          title={t(($) => $.filters.remove, { field: filterFieldText(key) })}
          onClick={() => onChange(clearFilter(filters, key))}
        >
          <X size={12} />
        </button>
      )}
    </span>
  );

  return (
    <div className="filterbar">
      <label className="filter-search">
        <Search size={14} className="muted" />
        <input
          value={filters.text}
          placeholder={t(($) => $.filters.searchPlaceholder)}
          aria-label={t(($) => $.filters.searchLabel)}
          onChange={(e) => set({ text: e.target.value })}
        />
        {filters.text && (
          <button type="button" className="filter-search-clear" title={t(($) => $.filters.clearText)} onClick={() => set({ text: '' })}>
            <X size={12} />
          </button>
        )}
      </label>
      {pill(
        'assignee',
        <Picker
          label={t(($) => $.filters.byAssignee)}
          multiple
          clearable
          value={assignees}
          onChange={(v) => set({ assignees: sorted(v) })}
          options={[
            { value: ASSIGNEE_ME, label: t(($) => $.filters.mine), icon: <Avatar user={me} size={16} /> },
            { value: ASSIGNEE_NONE, label: t(($) => $.common.unassigned), icon: <CircleUserRound size={16} className="muted" /> },
            ...people.map((u) => ({ value: u.id, label: u.name, icon: <Avatar user={u} size={16} /> })),
          ]}
          trigger={summary('assignee', <CircleUserRound size={14} />)}
        />,
      )}
      {pill(
        'priority',
        <Picker
          label={t(($) => $.filters.byPriority)}
          multiple
          clearable
          value={filters.priorities}
          onChange={(v) => set({ priorities: sorted<Priority>(v) })}
          options={PRIORITIES.map((p) => ({ value: p, label: t(($) => $.common.priority[p]), icon: <PriorityIcon priority={p} /> }))}
          trigger={summary('priority', <PriorityIcon priority={filters.priorities.length === 1 ? filters.priorities[0] : 'media'} />)}
        />,
      )}
      {pill(
        'label',
        <Picker
          label={t(($) => $.filters.byLabel)}
          multiple
          clearable
          value={filters.labels}
          onChange={(v) => set({ labels: sorted(v) })}
          options={labelNames.map((n) => ({ value: n, label: n, icon: <span className="dot" style={{ background: labelColors.get(n) }} /> }))}
          trigger={summary('label', <Tag size={14} />)}
        />,
      )}
      {isFiltered(filters) && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange({ ...EMPTY_FILTERS, groupId: filters.groupId })}>
          <X size={14} /> {t(($) => $.filters.clear)}
        </button>
      )}
      {onLayout && (
        <div className="segmented" role="group" aria-label={t(($) => $.filters.layout)}>
          <button
            type="button"
            aria-pressed={layout === 'tablero'}
            className={layout === 'tablero' ? 'on' : ''}
            onClick={() => onLayout('tablero')}
            title={t(($) => $.filters.board)}
          >
            <LayoutGrid size={14} /> {t(($) => $.filters.board)}
          </button>
          <button
            type="button"
            aria-pressed={layout === 'lista'}
            className={layout === 'lista' ? 'on' : ''}
            onClick={() => onLayout('lista')}
            title={t(($) => $.filters.list)}
          >
            <List size={14} /> {t(($) => $.filters.list)}
          </button>
        </div>
      )}
    </div>
  );
}
