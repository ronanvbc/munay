import { Layers, Save, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SavedView, ViewFilters } from '../../../shared/types';
import { FilterBar } from '../../components/FilterBar';
import { EmptyState } from '../../components/ui';
import { navigate } from '../../lib/router';
import { useStore } from '../../lib/store';
import { PageHeader } from '../../components/PageHeader';
import { ProjectsArea } from '../projects/ProjectsArea';

export function ViewPage({ viewId }: { viewId: string }) {
  const { data, saveViews } = useStore();
  const view = data.views.find((v) => v.id === viewId);
  const [filters, setFilters] = useState<ViewFilters | null>(view?.filters ?? null);
  const [layout, setLayout] = useState<SavedView['layout']>(view?.layout ?? 'lista');

  useEffect(() => {
    setFilters(view?.filters ?? null);
    setLayout(view?.layout ?? 'lista');
  }, [view]);

  if (!view || !filters) return <EmptyState icon={<Layers size={28} />} title="Vista no encontrada" />;

  const groups = view.filters.groupId ? data.groups.filter((g) => g.id === view.filters.groupId) : data.groups;
  const dirty = JSON.stringify(filters) !== JSON.stringify(view.filters) || layout !== view.layout;
  const scope = view.filters.groupId ? (groups[0]?.name ?? 'grupo') : 'Todos mis grupos';

  return (
    <div className="page">
      <PageHeader title={view.name} icon={<Layers size={18} className="muted" />}>
        <span className="muted">{scope}</span>
        {dirty && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void saveViews(data.views.map((v) => (v.id === view.id ? { ...v, filters, layout } : v)))}
          >
            <Save size={14} /> Guardar cambios
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-danger"
          onClick={() => {
            if (!confirm(`¿Eliminar la vista «${view.name}»?`)) return;
            void saveViews(data.views.filter((v) => v.id !== view.id));
            navigate({ page: 'inbox' });
          }}
        >
          <Trash2 size={14} /> Eliminar vista
        </button>
      </PageHeader>
      <div className="page-sub">
        <FilterBar filters={filters} onChange={setFilters} groups={groups} layout={layout} onLayout={setLayout} />
      </div>
      <div className="page-body page-body-flush">
        <ProjectsArea groups={groups} filters={filters} layout={layout} />
      </div>
    </div>
  );
}
