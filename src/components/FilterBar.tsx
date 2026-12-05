import { CircleUserRound, LayoutGrid, List, Search, Tag, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PRIORITIES } from '../../shared/logic';
import type { GroupData, Priority, SavedView, ViewFilters } from '../../shared/types';
import { EMPTY_FILTERS, activeFilters, clearFilter, isFiltered } from '../../shared/filters';
import { filterFieldText, filterValueText } from '../lib/filterText';
import { useStore } from '../lib/store';
import { Avatar, Picker, PriorityIcon, TriggerText } from './ui';

interface Props {
  filters: ViewFilters;
  onChange: (f: ViewFilters) => void;
  groups: GroupData[];
  layout: SavedView['layout'];
  onLayout?: (l: SavedView['layout']) => void;
}

export function FilterBar({ filters, onChange, groups, layout, onLayout }: Props) {
  const { t } = useTranslation(['components', 'common']);
  const { data, me } = useStore();
  const set = (patch: Partial<ViewFilters>) => onChange({ ...filters, ...patch });
  const visibleIds = new Set(groups.flatMap((g) => g.memberIds));
  const people = data.users.filter((u) => u.isAdmin || visibleIds.has(u.id));
  const labelNames = [...new Set(groups.flatMap((g) => g.workspace.labels.map((l) => l.name)))].sort();
  const userName = (id: string) => data.users.find((u) => u.id === id)?.name;
  const active = activeFilters(filters);
  const assigneeLabel =
    filters.assignee === 'todos'
      ? t(($) => $.filters.assignee)
      : filters.assignee === 'yo'
        ? t(($) => $.filters.mine)
        : filters.assignee === 'sin'
          ? t(($) => $.common.unassigned)
          : (userName(filters.assignee) ?? t(($) => $.filters.assignee));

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
      </label>
      <Picker
        label={t(($) => $.filters.byAssignee)}
        value={filters.assignee}
        onChange={(v) => set({ assignee: v as string })}
        options={[
          { value: 'todos', label: t(($) => $.filters.anyone) },
          { value: 'yo', label: t(($) => $.filters.mine), icon: <Avatar user={me} size={16} /> },
          { value: 'sin', label: t(($) => $.common.unassigned), icon: <CircleUserRound size={16} className="muted" /> },
          ...people.map((u) => ({ value: u.id, label: u.name, icon: <Avatar user={u} size={16} /> })),
        ]}
        className={filters.assignee !== 'todos' ? 'filter-on' : ''}
        trigger={
          <TriggerText>
            <CircleUserRound size={14} /> {assigneeLabel}
          </TriggerText>
        }
      />
      <Picker
        label={t(($) => $.filters.byPriority)}
        value={filters.priority}
        onChange={(v) => set({ priority: v as Priority | 'todas' })}
        options={[
          { value: 'todas', label: t(($) => $.filters.all) },
          ...PRIORITIES.map((p) => ({ value: p, label: t(($) => $.common.priority[p]), icon: <PriorityIcon priority={p} /> })),
        ]}
        className={filters.priority !== 'todas' ? 'filter-on' : ''}
        trigger={
          <TriggerText>
            <PriorityIcon priority={filters.priority === 'todas' ? 'media' : filters.priority} />
            {filters.priority === 'todas' ? t(($) => $.filters.priority) : t(($) => $.common.priority[filters.priority as Priority])}
          </TriggerText>
        }
      />
      <Picker
        label={t(($) => $.filters.byLabel)}
        value={filters.label ?? ''}
        onChange={(v) => set({ label: (v as string) || null })}
        options={[{ value: '', label: t(($) => $.filters.all) }, ...labelNames.map((n) => ({ value: n, label: n }))]}
        className={filters.label ? 'filter-on' : ''}
        trigger={
          <TriggerText>
            <Tag size={14} /> {filters.label ?? t(($) => $.filters.label)}
          </TriggerText>
        }
      />
      {active.length > 0 && (
        <div className="chips filter-chips">
          {active.map((f) => {
            const field = filterFieldText(f.key);
            return (
              <button
                key={f.key}
                type="button"
                className="chip chip-on"
                title={t(($) => $.filters.remove, { field })}
                onClick={() => onChange(clearFilter(filters, f.key))}
              >
                <span className="muted">{field}</span>
                <span>{filterValueText(f.value, userName)}</span>
                <X size={12} />
              </button>
            );
          })}
        </div>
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
