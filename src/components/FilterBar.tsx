import { CircleUserRound, LayoutGrid, List, Search, Tag, X } from 'lucide-react';
import { PRIORITIES, PRIORITY_LABEL } from '../../shared/logic';
import type { GroupData, Priority, SavedView, ViewFilters } from '../../shared/types';
import { EMPTY_FILTERS, activeFilters, clearFilter, isFiltered } from '../../shared/filters';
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
  const { data, me } = useStore();
  const set = (patch: Partial<ViewFilters>) => onChange({ ...filters, ...patch });
  const visibleIds = new Set(groups.flatMap((g) => g.memberIds));
  const people = data.users.filter((u) => u.isAdmin || visibleIds.has(u.id));
  const labelNames = [...new Set(groups.flatMap((g) => g.workspace.labels.map((l) => l.name)))].sort();
  const active = activeFilters(filters, { userName: (id) => data.users.find((u) => u.id === id)?.name ?? 'Alguien' });
  const assigneeLabel =
    filters.assignee === 'todos'
      ? 'Responsable'
      : filters.assignee === 'yo'
        ? 'Asignados a mí'
        : filters.assignee === 'sin'
          ? 'Sin responsable'
          : (data.users.find((u) => u.id === filters.assignee)?.name ?? 'Responsable');

  return (
    <div className="filterbar">
      <label className="filter-search">
        <Search size={14} className="muted" />
        <input value={filters.text} placeholder="Filtrar…" aria-label="Filtrar por texto" onChange={(e) => set({ text: e.target.value })} />
      </label>
      <Picker
        label="Filtrar por responsable"
        value={filters.assignee}
        onChange={(v) => set({ assignee: v as string })}
        options={[
          { value: 'todos', label: 'Cualquiera' },
          { value: 'yo', label: 'Asignados a mí', icon: <Avatar user={me} size={16} /> },
          { value: 'sin', label: 'Sin responsable', icon: <CircleUserRound size={16} className="muted" /> },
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
        label="Filtrar por prioridad"
        value={filters.priority}
        onChange={(v) => set({ priority: v as Priority | 'todas' })}
        options={[{ value: 'todas', label: 'Todas' }, ...PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p], icon: <PriorityIcon priority={p} /> }))]}
        className={filters.priority !== 'todas' ? 'filter-on' : ''}
        trigger={
          <TriggerText>
            <PriorityIcon priority={filters.priority === 'todas' ? 'media' : filters.priority} />
            {filters.priority === 'todas' ? 'Prioridad' : PRIORITY_LABEL[filters.priority]}
          </TriggerText>
        }
      />
      <Picker
        label="Filtrar por etiqueta"
        value={filters.label ?? ''}
        onChange={(v) => set({ label: (v as string) || null })}
        options={[{ value: '', label: 'Todas' }, ...labelNames.map((n) => ({ value: n, label: n }))]}
        className={filters.label ? 'filter-on' : ''}
        trigger={
          <TriggerText>
            <Tag size={14} /> {filters.label ?? 'Etiqueta'}
          </TriggerText>
        }
      />
      {active.length > 0 && (
        <div className="chips filter-chips">
          {active.map((f) => (
            <button
              key={f.key}
              type="button"
              className="chip chip-on"
              title={`Quitar filtro: ${f.label}`}
              onClick={() => onChange(clearFilter(filters, f.key))}
            >
              <span className="muted">{f.label}</span>
              <span>{f.value}</span>
              <X size={12} />
            </button>
          ))}
        </div>
      )}
      {isFiltered(filters) && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange({ ...EMPTY_FILTERS, groupId: filters.groupId })}>
          <X size={14} /> Limpiar
        </button>
      )}
      {onLayout && (
        <div className="segmented" role="group" aria-label="Diseño">
          <button
            type="button"
            aria-pressed={layout === 'tablero'}
            className={layout === 'tablero' ? 'on' : ''}
            onClick={() => onLayout('tablero')}
            title="Tablero"
          >
            <LayoutGrid size={14} /> Tablero
          </button>
          <button type="button" aria-pressed={layout === 'lista'} className={layout === 'lista' ? 'on' : ''} onClick={() => onLayout('lista')} title="Lista">
            <List size={14} /> Lista
          </button>
        </div>
      )}
    </div>
  );
}
