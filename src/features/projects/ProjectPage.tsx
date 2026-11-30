import { BookmarkPlus, ChevronRight, Download, FolderX, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { buildExport, collectImageIds } from '../../../shared/importExport';
import { datesInOrder, PALETTE, templateFrom } from '../../../shared/logic';
import { PROJECT_TABS, type ProjectTab } from '../../../shared/routes';
import { can, explainCapability } from '../../../shared/permissions';
import type { CustomSection, GroupData, Project } from '../../../shared/types';
import { ActivitiesTab } from './ActivitiesTab';
import { Comments } from '../comments/Comments';
import { ColorPicker, DateField, EditableText } from '../../components/Editable';
import { RichText } from '../../components/content/RichText';
import { HistoryList } from '../../components/HistoryList';
import { ImageGallery } from '../../components/content/ImageGallery';
import { IssuesTab } from '../issues/IssuesTab';
import { Modal } from '../../components/Modal';
import { AssigneePicker, LabelPicker, MembersPicker, PriorityPicker, StatePicker } from '../../components/properties';
import { Avatar, AvatarStack, EmptyState } from '../../components/ui';
import { formatDateTime, formatDay, formatRelative, newId, slugify, today } from '../../lib/format';
import { downloadJson, exportImages } from '../../lib/io';
import { href, navigate, replaceRoute } from '../../lib/router';
import { GroupProvider, useGroup, useStore } from '../../lib/store';
import { GroupBadge } from '../../components/GroupBadge';
import { SaveTemplateModal } from '../templates/SaveTemplateModal';

type Tab = 'descripcion' | 'actividades' | 'issues' | 'historial' | `seccion:${string}`;

export function ProjectPage({ groupId, projectId, tab }: { groupId: string; projectId: string; tab?: ProjectTab }) {
  const { data } = useStore();
  const group = data.groups.find((g) => g.id === groupId);
  const project = group?.workspace.projects.find((p) => p.id === projectId);
  if (!group || !project) {
    return (
      <EmptyState icon={<FolderX size={28} />} title="Proyecto no disponible">
        Puede que se haya eliminado o que pertenezca a un grupo al que no tienes acceso.
      </EmptyState>
    );
  }
  return (
    <GroupProvider group={group}>
      <ProjectContent key={project.id} group={group} project={project} urlTab={tab} />
    </GroupProvider>
  );
}

const isProjectTab = (t: Tab): t is ProjectTab => (PROJECT_TABS as readonly string[]).includes(t);

/** Días entre dos fechas AAAA-MM-DD (positivo si `to` es posterior). */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

function ProjectContent({ group, project, urlTab }: { group: GroupData; project: Project; urlTab?: ProjectTab }) {
  const { dispatch, ws } = useGroup();
  const { me, user, userName } = useStore();
  // Misma regla que el servidor: solo quien lo creó o un administrador.
  const canDelete = can(me, 'project.delete', { ownerId: project.createdBy ?? null });
  // Lead y miembros (quién ve el proyecto): los cambia el lead (o quien lo creó si no hay lead) o un administrador.
  const canManage = can(me, 'project.members', { ownerId: project.assigneeId ?? project.createdBy ?? null });
  const lead = user(project.assigneeId);
  const members = (project.memberIds ?? []).map((id) => user(id)).filter((u) => u !== undefined);
  // La pestaña va en la dirección (/proyecto/…/issues): «atrás» y el enlace desde una issue vuelven a ella.
  const [tab, setTabState] = useState<Tab>(urlTab ?? 'descripcion');
  useEffect(() => {
    // Solo si la dirección cambió desde fuera (atrás/adelante, un enlace); las secciones propias no van en ella.
    setTabState((cur) => ((isProjectTab(cur) ? cur : undefined) === urlTab ? cur : (urlTab ?? 'descripcion')));
  }, [urlTab]);
  const setTab = (t: Tab) => {
    setTabState(t);
    replaceRoute({ page: 'proyecto', groupId: group.id, projectId: project.id, tab: isProjectTab(t) ? t : undefined });
  };
  const [addingSection, setAddingSection] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [exporting, setExporting] = useState(false);

  const section = project.sections.find((s) => tab === `seccion:${s.id}`);
  const current: Tab = tab.startsWith('seccion:') && !section ? 'descripcion' : tab;
  const history = ws.history.filter((h) => h.projectId === project.id);
  const openIssues = project.issues.filter((i) => i.status !== 'cerrado').length;
  const done = project.activities.filter((a) => a.done).length;
  const closedIssues = project.issues.length - openIssues;
  const total = project.activities.length + project.issues.length;
  const percent = total ? Math.round(((done + closedIssues) / total) * 100) : 0;
  const start = project.startDate ?? null;
  const target = project.targetDate ?? null;
  const setDates = (patch: { startDate?: string | null; targetDate?: string | null }) => {
    if (datesInOrder(patch.startDate === undefined ? start : patch.startDate, patch.targetDate === undefined ? target : patch.targetDate)) {
      dispatch({ type: 'project/update', projectId: project.id, patch });
    }
  };
  const projectComments = project.comments.filter((c) => c.issueId === null).length;

  const exportProject = async () => {
    setExporting(true);
    try {
      const images = await exportImages(collectImageIds([project]));
      downloadJson(`munay-${slugify(project.name)}.json`, buildExport(ws, [project.id], images, new Date()));
    } finally {
      setExporting(false);
    }
  };

  const remove = () => {
    if (!confirm(`¿Eliminar el proyecto «${project.name}»? La eliminación quedará en el historial.`)) return;
    dispatch({ type: 'project/delete', projectId: project.id });
    navigate({ page: 'grupo', groupId: group.id });
  };

  const tabs: { id: Tab; label: string; count?: number; color?: string }[] = [
    { id: 'descripcion', label: 'Descripción', count: projectComments || undefined },
    { id: 'actividades', label: 'Actividades', count: project.activities.length || undefined },
    { id: 'issues', label: 'Issues', count: openIssues || undefined },
    ...project.sections.map((s) => ({ id: `seccion:${s.id}` as Tab, label: s.label, color: s.color })),
  ];

  return (
    <div className="page project-page">
      <header className="page-header">
        <nav className="breadcrumb" aria-label="Ruta">
          <a href={href({ page: 'grupo', groupId: group.id })}>
            <GroupBadge group={group} /> {group.name}
          </a>
          <ChevronRight size={14} className="muted" />
          <span aria-current="page">{project.name}</span>
        </nav>
        <div className="page-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSavingTemplate(true)}>
            <BookmarkPlus size={14} /> Guardar como plantilla
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={exportProject} disabled={exporting}>
            <Download size={14} /> {exporting ? 'Exportando…' : 'Exportar'}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-danger"
            onClick={remove}
            disabled={!canDelete}
            title={
              canDelete
                ? 'Eliminar el proyecto'
                : `${explainCapability('project.delete')}${project.createdBy ? ` Lo creó ${userName(project.createdBy)}.` : ''}`
            }
          >
            <Trash2 size={14} /> Eliminar
          </button>
        </div>
      </header>

      <div className="project-layout">
        <div className="project-main">
          <EditableText
            className="project-name"
            value={project.name}
            label="Nombre del proyecto"
            onCommit={(name) => dispatch({ type: 'project/rename', projectId: project.id, name })}
          />
          <nav className="tabs" role="tablist" aria-label="Secciones del proyecto">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={current === t.id}
                className={`tab${current === t.id ? ' tab-on' : ''}`}
                onClick={() => setTab(t.id)}
              >
                {t.color && <span className="dot" style={{ background: t.color }} aria-hidden />}
                {t.label}
                {t.count !== undefined && <span className="tab-count">{t.count}</span>}
              </button>
            ))}
            <button type="button" className="tab tab-add" onClick={() => setAddingSection(true)} title="Crear un botón personalizado">
              <Plus size={14} /> Personalizado
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={current === 'historial'}
              className={`tab tab-end${current === 'historial' ? ' tab-on' : ''}`}
              onClick={() => setTab('historial')}
            >
              Historial <span className="tab-count">{history.length}</span>
            </button>
          </nav>

          {current === 'descripcion' && (
            <div className="tab-panel">
              <RichText
                value={project.description}
                onCommit={(description) => dispatch({ type: 'project/describe', projectId: project.id, description })}
                groupId={group.id}
                label="Descripción del proyecto"
                placeholder="Añade una descripción… objetivo, alcance, enlaces. Pega imágenes: la primera será la portada de la tarjeta."
                minRows={8}
              />
              {project.imageIds.length > 0 && (
                <div className="attachments">
                  <h3 className="section-title">Adjuntos</h3>
                  <ImageGallery projectId={project.id} target={{ kind: 'project' }} imageIds={project.imageIds} />
                </div>
              )}
              <h3 className="section-title">Comentarios</h3>
              <Comments project={project} issueId={null} />
            </div>
          )}
          {current === 'actividades' && <ActivitiesTab project={project} />}
          {current === 'issues' && <IssuesTab project={project} />}
          {current === 'historial' && (
            <div className="tab-panel">
              <HistoryList entries={history} />
            </div>
          )}
          {section && <SectionTab key={section.id} project={project} section={section} onDeleted={() => setTab('descripcion')} />}
        </div>

        <aside className="project-aside" aria-label="Propiedades">
          <dl className="props">
            <dt>Estado</dt>
            <dd>
              <StatePicker
                group={group}
                value={project.stateId}
                onChange={(stateId) => dispatch({ type: 'project/move', projectId: project.id, stateId, beforeProjectId: null })}
              />
            </dd>
            <dt>Prioridad</dt>
            <dd>
              <PriorityPicker
                value={project.priority}
                onChange={(priority) => dispatch({ type: 'project/update', projectId: project.id, patch: { priority } })}
              />
            </dd>
            <dt>Lead</dt>
            <dd>
              {canManage ? (
                <AssigneePicker
                  group={group}
                  label="Lead"
                  value={project.assigneeId}
                  onChange={(assigneeId) => dispatch({ type: 'project/update', projectId: project.id, patch: { assigneeId } })}
                />
              ) : (
                <span className="prop-text prop-people" title={explainCapability('project.members')}>
                  {lead ? <Avatar user={lead} size={18} /> : null}
                  {lead?.name ?? 'Sin lead'}
                </span>
              )}
            </dd>
            <dt>Miembros</dt>
            <dd>
              {canManage ? (
                <MembersPicker
                  group={group}
                  leadId={project.assigneeId}
                  value={project.memberIds ?? []}
                  onChange={(memberIds) => dispatch({ type: 'project/update', projectId: project.id, patch: { memberIds } })}
                />
              ) : (
                <span className="prop-text prop-people" title={explainCapability('project.members')}>
                  {members.length ? <AvatarStack users={members} max={5} /> : null}
                  {members.length ? members.map((u) => u.name).join(', ') : 'Sin miembros'}
                </span>
              )}
            </dd>
            <dt>Etiquetas</dt>
            <dd>
              <LabelPicker
                group={group}
                value={project.labelIds}
                onChange={(labelIds) => dispatch({ type: 'project/update', projectId: project.id, patch: { labelIds } })}
              />
            </dd>
            <dt>Inicio</dt>
            <dd>
              <DateField value={start} label="Fecha de inicio" max={target} onCommit={(startDate) => setDates({ startDate })} />
            </dd>
            <dt>Fin</dt>
            <dd>
              <DateField value={target} label="Fecha de fin" min={start} onCommit={(targetDate) => setDates({ targetDate })} />
            </dd>
            {(start || target) && (
              <>
                <dt />
                <dd className="prop-text prop-hint">
                  <DatesHint start={start} target={target} complete={total > 0 && percent === 100} />
                </dd>
              </>
            )}
            <dt>Progreso</dt>
            <dd className="prop-progress">
              {total ? (
                <>
                  <div className="progress-track" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso">
                    <div className="progress-bar" style={{ width: `${percent}%` }} />
                  </div>
                  <span className="prop-text">
                    {percent} %{project.activities.length > 0 && ` · ${done}/${project.activities.length} actividades`}
                    {project.issues.length > 0 && ` · ${closedIssues}/${project.issues.length} issues`}
                  </span>
                </>
              ) : (
                <span className="prop-text">Sin actividades ni issues</span>
              )}
            </dd>
            <dt>Creado</dt>
            <dd className="prop-text">
              {formatDateTime(project.createdAt)}
              {project.createdBy && <span className="muted"> · por {userName(project.createdBy)}</span>}
            </dd>
            <dt>Actualizado</dt>
            <dd className="prop-text" title={formatDateTime(project.updatedAt)}>
              {formatRelative(project.updatedAt)}
            </dd>
          </dl>
        </aside>
      </div>

      {savingTemplate && (
        <SaveTemplateModal
          defaultName={project.name}
          kindLabel="proyecto"
          onClose={() => setSavingTemplate(false)}
          onSave={(name) => {
            dispatch({ type: 'template/add', template: templateFrom('project', project, name, newId()) });
            setSavingTemplate(false);
          }}
        />
      )}
      {addingSection && (
        <NewSectionModal
          onClose={() => setAddingSection(false)}
          onCreate={(label, color) => {
            const id = newId();
            dispatch({ type: 'section/add', projectId: project.id, id, label, color });
            setTab(`seccion:${id}`);
            setAddingSection(false);
          }}
        />
      )}
    </div>
  );
}

/** «Empieza en 3 días», «Quedan 12 días», «Venció hace 2 días»… según hoy. */
function DatesHint({ start, target, complete }: { start: string | null; target: string | null; complete: boolean }) {
  const now = today();
  const plural = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`;
  if (start && start > now) return <>Empieza en {plural(daysBetween(now, start))}</>;
  if (!target) return <>En curso desde hace {plural(daysBetween(start ?? now, now))}</>;
  if (complete) return <>Completado · fin previsto el {formatDay(target)}</>;
  const left = daysBetween(now, target);
  if (left < 0) return <span className="overdue">Venció hace {plural(-left)}</span>;
  if (left === 0) return <span className="due-soon">Vence hoy</span>;
  return (
    <>
      Quedan {plural(left)}
      {start && <span className="muted"> · {plural(daysBetween(start, target) + 1)} en total</span>}
    </>
  );
}

function SectionTab({ project, section, onDeleted }: { project: Project; section: CustomSection; onDeleted: () => void }) {
  const { group, dispatch } = useGroup();
  const update = (patch: Partial<Pick<CustomSection, 'label' | 'color' | 'content'>>) =>
    dispatch({ type: 'section/update', projectId: project.id, sectionId: section.id, patch });

  return (
    <div className="tab-panel">
      <div className="section-head">
        <EditableText className="section-name" value={section.label} label="Nombre del botón" onCommit={(label) => update({ label })} />
        <ColorPicker value={section.color} label="Color del botón" onChange={(color) => update({ color })} />
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-danger"
          onClick={() => {
            if (!confirm(`¿Eliminar la sección «${section.label}» y su contenido?`)) return;
            dispatch({ type: 'section/delete', projectId: project.id, sectionId: section.id });
            onDeleted();
          }}
        >
          <Trash2 size={14} /> Eliminar sección
        </button>
      </div>
      <RichText
        value={section.content}
        onCommit={(content) => update({ content })}
        groupId={group.id}
        label={`Contenido de ${section.label}`}
        placeholder="Escribe aquí lo que necesites: notas, enlaces, acuerdos, capturas…"
        minRows={10}
      />
      {section.imageIds.length > 0 && <ImageGallery projectId={project.id} target={{ kind: 'section', id: section.id }} imageIds={section.imageIds} />}
    </div>
  );
}

function NewSectionModal({ onClose, onCreate }: { onClose: () => void; onCreate: (label: string, color: string) => void }) {
  const [label, setLabel] = useState('');
  const [color, setColor] = useState(PALETTE[2]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (label.trim()) onCreate(label.trim(), color);
  };
  return (
    <Modal title="Nuevo botón personalizado" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Nombre del botón</span>
          <input data-autofocus value={label} placeholder="Ej.: Diseños, Presupuesto, Riesgos" onChange={(e) => setLabel(e.target.value)} />
        </label>
        <div className="field">
          <span>Color</span>
          <ColorPicker value={color} label="Color del botón" onChange={setColor} />
        </div>
        <p className="muted">Se añade como una pestaña más del proyecto, con su propio texto e imágenes.</p>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={!label.trim()}>
            Crear
          </button>
        </div>
      </form>
    </Modal>
  );
}
