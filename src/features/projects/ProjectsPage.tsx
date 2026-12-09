import { Bookmark, FolderKanban, Plus } from 'lucide-react';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { EMPTY_FILTERS } from '../../../shared/filters';
import type { SavedView, ViewFilters } from '../../../shared/types';
import { FilterBar } from '../../components/FilterBar';
import { NewProjectModal } from './NewProjectModal';
import { EmptyState } from '../../components/ui';
import { newId } from '../../lib/format';
import { readPref, writePref } from '../../lib/prefs';
import { navigate } from '../../lib/router';
import { useStore } from '../../lib/store';
import { PageHeader } from '../../components/PageHeader';
import { ProjectsArea } from './ProjectsArea';
import { SaveViewModal } from '../../components/SaveViewModal';

/** Todos los proyectos de todos tus grupos, con los mismos filtros que una vista guardada. */
export function ProjectsPage() {
  const { t } = useTranslation(['projects', 'app']);
  const { data, saveViews } = useStore();
  const [filters, setFilters] = useState<ViewFilters>(EMPTY_FILTERS);
  // Como en la página de un grupo, el diseño elegido se recuerda en este navegador.
  const [layout, setLayoutState] = useState<SavedView['layout']>(() => (readPref('munay-layout-proyectos', 'tablero') === 'lista' ? 'lista' : 'tablero'));
  const setLayout = (l: SavedView['layout']) => {
    setLayoutState(l);
    writePref('munay-layout-proyectos', l);
  };
  const [panel, setPanel] = useState<'nuevo' | 'vista' | null>(null);
  const groups = filters.groupId ? data.groups.filter((g) => g.id === filters.groupId) : data.groups;
  const total = data.groups.reduce((n, g) => n + g.workspace.projects.length, 0);

  return (
    <div className="page">
      <PageHeader title={t(($) => $.app.nav.projects)} icon={<FolderKanban size={18} className="muted" />}>
        <span className="muted">{t(($) => $.page.summary, { total, count: data.groups.length })}</span>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setPanel('nuevo')} disabled={!data.groups.length}>
          <Plus size={14} /> {t(($) => $.page.newProject)}
        </button>
      </PageHeader>
      <div className="page-sub">
        {/* Con varios grupos, el tablero junta en una columna los estados que se llaman igual. */}
        <FilterBar filters={filters} onChange={setFilters} groups={data.groups} layout={layout} onLayout={setLayout} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPanel('vista')} title={t(($) => $.page.saveViewHint)}>
          <Bookmark size={14} /> {t(($) => $.page.saveView)}
        </button>
      </div>
      <div className="page-body page-body-flush">
        {total === 0 ? (
          <EmptyState icon={<FolderKanban size={28} />} title={t(($) => $.page.emptyTitle)}>
            <Trans t={t} i18nKey={($) => $.page.emptyBody} components={{ kbd: <kbd /> }} />
          </EmptyState>
        ) : (
          <ProjectsArea groups={groups} filters={filters} layout={layout} />
        )}
      </div>
      {panel === 'nuevo' && <NewProjectModal groupId={filters.groupId ?? undefined} onClose={() => setPanel(null)} />}
      {panel === 'vista' && (
        <SaveViewModal
          onClose={() => setPanel(null)}
          onSave={(name) => {
            const view: SavedView = { id: newId(), name, layout, filters };
            void saveViews([...data.views, view]);
            setPanel(null);
            navigate({ page: 'vista', viewId: view.id });
          }}
        />
      )}
    </div>
  );
}
