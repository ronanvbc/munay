import { ArrowLeftRight, Bookmark, Columns3, FileText, History, Lock, Plus, Settings2, Tag } from 'lucide-react';
import { useRef, useState } from 'react';
import { EMPTY_FILTERS } from '../../../shared/filters';
import type { GroupData, SavedView, ViewFilters } from '../../../shared/types';
import { FilterBar } from '../../components/FilterBar';
import { HistoryPanel } from './HistoryPanel';
import { ImportExportPanel } from './ImportExportPanel';
import { LabelsPanel } from './LabelsPanel';
import { NewProjectModal } from '../projects/NewProjectModal';
import { StatesPanel } from './StatesPanel';
import { TemplatesPanel } from '../templates/TemplatesPanel';
import { AvatarStack, EmptyState, Popover } from '../../components/ui';
import { newId } from '../../lib/format';
import { href, navigate } from '../../lib/router';
import { GroupProvider, useStore } from '../../lib/store';
import { GroupBadge } from '../../components/GroupBadge';
import { GroupTabs } from './GroupTabs';
import { PageHeader } from '../../components/PageHeader';
import { ProjectsArea } from '../projects/ProjectsArea';
import { readPref, writePref } from '../../lib/prefs';
import { SaveViewModal } from '../../components/SaveViewModal';

type Panel = 'estados' | 'etiquetas' | 'plantillas' | 'historial' | 'transferir' | 'nuevo' | 'vista' | null;

const SETTINGS: { panel: Exclude<Panel, 'nuevo' | 'vista' | null>; label: string; hint: string; icon: typeof Tag }[] = [
  { panel: 'estados', label: 'Estados', hint: 'Columnas del tablero', icon: Columns3 },
  { panel: 'etiquetas', label: 'Etiquetas', hint: 'Para clasificar proyectos e issues', icon: Tag },
  { panel: 'plantillas', label: 'Plantillas', hint: 'Proyectos e issues reutilizables', icon: FileText },
  { panel: 'historial', label: 'Historial', hint: 'Todo lo que ha cambiado', icon: History },
  { panel: 'transferir', label: 'Importar / Exportar', hint: 'Copia de proyectos en un archivo de Munay', icon: ArrowLeftRight },
];

/** La configuración del grupo se usa poco: va en un menú en lugar de cinco botones a la vista. */
function GroupSettingsMenu({ onPick }: { onPick: (p: Panel) => void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={button} type="button" className="btn btn-ghost btn-sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Settings2 size={14} /> Ajustes del grupo
      </button>
      {open && (
        <Popover anchor={button.current} onClose={() => setOpen(false)} align="right">
          <div className="menu" role="menu">
            {SETTINGS.map(({ panel, label, hint, icon: Icon }) => (
              <button
                key={panel}
                type="button"
                role="menuitem"
                className="popover-item menu-item-rich"
                onClick={() => {
                  setOpen(false);
                  onPick(panel);
                }}
              >
                <Icon size={15} />
                <span>
                  {label}
                  <small className="muted">{hint}</small>
                </span>
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}

export function GroupPage({ groupId }: { groupId: string }) {
  const { data } = useStore();
  const group = data.groups.find((g) => g.id === groupId);
  if (!group) {
    return (
      <EmptyState icon={<Lock size={28} />} title="Grupo no disponible">
        No existe o no perteneces a él. Solo ves la información de tus grupos.
      </EmptyState>
    );
  }
  return <GroupContent key={group.id} group={group} />;
}

function GroupContent({ group }: { group: GroupData }) {
  const { data, saveViews, user } = useStore();
  const [filters, setFilters] = useState<ViewFilters>({ ...EMPTY_FILTERS, groupId: group.id });
  const [layout, setLayoutState] = useState<SavedView['layout']>(() => (readPref(`munay-layout-${group.id}`, 'tablero') === 'lista' ? 'lista' : 'tablero'));
  const [panel, setPanel] = useState<Panel>(null);
  const members = group.memberIds.map((id) => user(id)).filter((u) => u !== undefined);
  const setLayout = (l: SavedView['layout']) => {
    setLayoutState(l);
    writePref(`munay-layout-${group.id}`, l);
  };
  const close = () => setPanel(null);

  return (
    <GroupProvider group={group}>
      <div className="page">
        <PageHeader title={group.name} icon={<GroupBadge group={group} size={22} />}>
          <GroupTabs group={group} current="proyectos" />
          <a href={href({ page: 'miembros' })} title="Ver miembros">
            <AvatarStack users={members} />
          </a>
          <GroupSettingsMenu onPick={setPanel} />
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setPanel('nuevo')}>
            <Plus size={14} /> Nuevo proyecto
          </button>
        </PageHeader>
        <div className="page-sub">
          <FilterBar filters={filters} onChange={setFilters} groups={[group]} layout={layout} onLayout={setLayout} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPanel('vista')} title="Guardar filtros y diseño como vista">
            <Bookmark size={14} /> Guardar vista
          </button>
        </div>
        <div className="page-body page-body-flush">
          {group.workspace.projects.length === 0 ? (
            <EmptyState icon={<Columns3 size={28} />} title="Todavía no hay proyectos">
              Crea el primero con «Nuevo proyecto» o pulsa <kbd>C</kbd>. Luego arrástralo entre estados.
            </EmptyState>
          ) : (
            <ProjectsArea groups={[group]} filters={filters} layout={layout} />
          )}
        </div>
      </div>
      {panel === 'estados' && <StatesPanel onClose={close} />}
      {panel === 'etiquetas' && <LabelsPanel onClose={close} />}
      {panel === 'plantillas' && <TemplatesPanel onClose={close} />}
      {panel === 'historial' && <HistoryPanel onClose={close} />}
      {panel === 'transferir' && <ImportExportPanel onClose={close} />}
      {panel === 'nuevo' && <NewProjectModal groupId={group.id} onClose={close} />}
      {panel === 'vista' && (
        <SaveViewModal
          onClose={close}
          onSave={(name) => {
            const view: SavedView = { id: newId(), name, layout, filters };
            void saveViews([...data.views, view]);
            close();
            navigate({ page: 'vista', viewId: view.id });
          }}
        />
      )}
    </GroupProvider>
  );
}
