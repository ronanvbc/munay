import { Columns3, Layers, List, Plus, Trash2 } from 'lucide-react';
import { describeFilters } from '../../../shared/filters';
import { EmptyState } from '../../components/ui';
import { href, navigate } from '../../lib/router';
import { useStore } from '../../lib/store';
import { GroupBadge } from '../../components/GroupBadge';
import { PageHeader } from '../../components/PageHeader';

/** Tus vistas guardadas: qué filtran, dónde y cómo se muestran. */
export function ViewsPage() {
  const { data, saveViews } = useStore();
  const userName = (id: string) => data.users.find((u) => u.id === id)?.name ?? 'Alguien';

  return (
    <div className="page">
      <PageHeader title="Vistas" icon={<Layers size={18} className="muted" />}>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate({ page: 'proyectos' })}>
          <Plus size={14} /> Nueva vista
        </button>
      </PageHeader>
      <div className="page-body">
        {data.views.length === 0 ? (
          <EmptyState icon={<Layers size={28} />} title="Aún no tienes vistas">
            Una vista guarda unos filtros y un diseño para volver a ellos con un clic. Ve a <a href={href({ page: 'proyectos' })}>Proyectos</a> o a un grupo,
            filtra y pulsa «Guardar vista». Solo tú las ves.
          </EmptyState>
        ) : (
          <div className="list">
            {data.views.map((v) => {
              const group = v.filters.groupId ? data.groups.find((g) => g.id === v.filters.groupId) : undefined;
              const summary = describeFilters(v.filters, { userName }) || 'Sin filtros';
              return (
                <div key={v.id} className="list-row view-row">
                  <a className="view-row-main" href={href({ page: 'vista', viewId: v.id })}>
                    <Layers size={15} className="muted" />
                    <span className="list-title">{v.name}</span>
                    <span className="muted list-context">{summary}</span>
                  </a>
                  <span className="inbox-group">
                    {group ? (
                      <>
                        <GroupBadge group={group} size={14} /> {group.name}
                      </>
                    ) : (
                      'Todos mis grupos'
                    )}
                  </span>
                  <span className="muted view-layout" title={v.layout === 'tablero' ? 'Tablero' : 'Lista'}>
                    {v.layout === 'tablero' ? <Columns3 size={14} /> : <List size={14} />}
                  </span>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    aria-label={`Eliminar la vista ${v.name}`}
                    onClick={() => {
                      if (confirm(`¿Eliminar la vista «${v.name}»?`)) void saveViews(data.views.filter((x) => x.id !== v.id));
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
