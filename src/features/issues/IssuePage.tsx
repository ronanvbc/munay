import { BookmarkPlus, ChevronRight, CircleDot, FolderKanban, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ISSUE_STATUS_LABEL, ISSUE_STATUSES, templateFrom, type IssuePatch } from '../../../shared/logic';
import type { GroupData, Issue, IssueStatus, Project } from '../../../shared/types';
import { Comments } from '../comments/Comments';
import { EditableText } from '../../components/Editable';
import { ImageGallery } from '../../components/content/ImageGallery';
import { StatusIcon } from './StatusIcon';
import { AssigneePicker, LabelPicker, PriorityPicker } from '../../components/properties';
import { RichText } from '../../components/content/RichText';
import { EmptyState, Picker, TriggerText } from '../../components/ui';
import { formatDateTime, formatRelative, newId } from '../../lib/format';
import { href, navigate } from '../../lib/router';
import { GroupProvider, useGroup, useStore } from '../../lib/store';
import { GroupBadge } from '../../components/GroupBadge';
import { SaveTemplateModal } from '../templates/SaveTemplateModal';

export function IssuePage({ groupId, projectId, issueId }: { groupId: string; projectId: string; issueId: string }) {
  const { data } = useStore();
  const group = data.groups.find((g) => g.id === groupId);
  const project = group?.workspace.projects.find((p) => p.id === projectId);
  const issue = project?.issues.find((i) => i.id === issueId);
  if (!group || !project || !issue) {
    return (
      <EmptyState icon={<CircleDot size={28} />} title="Issue no disponible">
        Puede que se haya eliminado o que pertenezca a un grupo al que no tienes acceso.
      </EmptyState>
    );
  }
  return (
    <GroupProvider group={group}>
      <IssueContent key={issue.id} group={group} project={project} issue={issue} />
    </GroupProvider>
  );
}

function IssueContent({ group, project, issue }: { group: GroupData; project: Project; issue: Issue }) {
  const { dispatch } = useGroup();
  const [savingTemplate, setSavingTemplate] = useState(false);
  const update = (patch: IssuePatch) => dispatch({ type: 'issue/update', projectId: project.id, issueId: issue.id, patch });
  const history = group.workspace.history
    .filter((h) => h.projectId === project.id && h.detail.includes(`«${issue.title}»`))
    .slice(-8)
    .reverse();

  return (
    <div className="page project-page">
      <header className="page-header">
        <nav className="breadcrumb" aria-label="Ruta">
          <a href={href({ page: 'grupo', groupId: group.id })}>
            <GroupBadge group={group} /> {group.name}
          </a>
          <ChevronRight size={14} className="muted" />
          <a href={href({ page: 'proyecto', groupId: group.id, projectId: project.id, tab: 'issues' })}>
            <FolderKanban size={14} /> {project.name}
          </a>
          <ChevronRight size={14} className="muted" />
          <span aria-current="page">
            {issue.number && (
              <span className="muted issue-key">
                {group.key}-{issue.number}
              </span>
            )}{' '}
            {issue.title}
          </span>
        </nav>
        <div className="page-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSavingTemplate(true)}>
            <BookmarkPlus size={14} /> Guardar como plantilla
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-danger"
            onClick={() => {
              if (!confirm(`¿Eliminar el issue «${issue.title}»? Quedará registrado en el historial.`)) return;
              dispatch({ type: 'issue/delete', projectId: project.id, issueId: issue.id });
              navigate({ page: 'proyecto', groupId: group.id, projectId: project.id });
            }}
          >
            <Trash2 size={14} /> Eliminar
          </button>
        </div>
      </header>

      <div className="project-layout">
        <div className="project-main">
          <div className="doc">
            <EditableText className="project-name" value={issue.title} label="Título del issue" onCommit={(title) => update({ title })} />
            <RichText
              value={issue.description}
              onCommit={(description) => update({ description })}
              groupId={group.id}
              label="Descripción del issue"
              placeholder="Añade una descripción… pasos, contexto y capturas de pantalla."
              minRows={8}
            />
            {issue.imageIds.length > 0 && (
              <div className="attachments">
                <h3 className="section-title">Adjuntos</h3>
                <ImageGallery projectId={project.id} target={{ kind: 'issue', id: issue.id }} imageIds={issue.imageIds} />
              </div>
            )}
            <h3 className="section-title">Actividad</h3>
            {history.length > 0 && (
              <ul className="activity-feed">
                {history.map((h) => (
                  <li key={h.id}>
                    <strong>{h.actorName ?? 'Sistema'}</strong> {h.action.toLowerCase()} · <span className="muted">{formatRelative(h.at)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Comments project={project} issueId={issue.id} />
          </div>
        </div>

        <aside className="project-aside" aria-label="Propiedades">
          <dl className="props">
            <dt>Estado</dt>
            <dd>
              <Picker
                label="Estado del issue"
                value={issue.status}
                onChange={(v) => update({ status: v as IssueStatus })}
                options={ISSUE_STATUSES.map((s) => ({ value: s, label: ISSUE_STATUS_LABEL[s], icon: <StatusIcon status={s} /> }))}
                trigger={
                  <TriggerText>
                    <StatusIcon status={issue.status} /> {ISSUE_STATUS_LABEL[issue.status]}
                  </TriggerText>
                }
              />
            </dd>
            <dt>Prioridad</dt>
            <dd>
              <PriorityPicker value={issue.priority} onChange={(priority) => update({ priority })} />
            </dd>
            <dt>Responsable</dt>
            <dd>
              <AssigneePicker group={group} project={project} value={issue.assigneeId} onChange={(assigneeId) => update({ assigneeId })} />
            </dd>
            <dt>Etiquetas</dt>
            <dd>
              <LabelPicker group={group} value={issue.labelIds} onChange={(labelIds) => update({ labelIds })} />
            </dd>
            <dt>Proyecto</dt>
            <dd className="prop-text">
              <a className="prop-link" href={href({ page: 'proyecto', groupId: group.id, projectId: project.id, tab: 'issues' })}>
                {project.name}
              </a>
            </dd>
            <dt>Creado</dt>
            <dd className="prop-text">{formatDateTime(issue.createdAt)}</dd>
          </dl>
        </aside>
      </div>
      {savingTemplate && (
        <SaveTemplateModal
          defaultName={issue.title}
          kindLabel="issue"
          onClose={() => setSavingTemplate(false)}
          onSave={(name) => {
            dispatch({ type: 'template/add', template: templateFrom('issue', issue, name, newId()) });
            setSavingTemplate(false);
          }}
        />
      )}
    </div>
  );
}
