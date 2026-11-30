import { CircleDot, ImageIcon, MessageSquare, Plus } from 'lucide-react';
import { useState } from 'react';
import { inlineImageIds, ISSUE_STATUS_LABEL, ISSUE_STATUSES } from '../../../shared/logic';
import type { Issue, IssueStatus, Project } from '../../../shared/types';
import { formatShortDate } from '../../lib/format';
import { navigate } from '../../lib/router';
import { useGroup } from '../../lib/store';
import { IssueComposer } from './IssueComposer';
import { StatusIcon } from './StatusIcon';
import { AssigneePicker, PriorityPicker } from '../../components/properties';
import { EmptyState, LabelChip, Picker } from '../../components/ui';

type Filter = 'todos' | IssueStatus;

export function IssuesTab({ project }: { project: Project }) {
  const { group } = useGroup();
  const [filter, setFilter] = useState<Filter>('todos');
  const [composing, setComposing] = useState(false);
  const shown = filter === 'todos' ? project.issues : project.issues.filter((i) => i.status === filter);

  return (
    <div className="tab-panel">
      <div className="issues-toolbar">
        <div className="chips" role="group" aria-label="Filtrar por estado">
          {(['todos', ...ISSUE_STATUSES] as Filter[]).map((f) => {
            const count = f === 'todos' ? project.issues.length : project.issues.filter((i) => i.status === f).length;
            return (
              <button key={f} type="button" className={`chip${filter === f ? ' chip-on' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f !== 'todos' && <StatusIcon status={f} />}
                {f === 'todos' ? 'Todos' : ISSUE_STATUS_LABEL[f]} <span className="muted">{count}</span>
              </button>
            );
          })}
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setComposing(true)}>
          <Plus size={14} /> Nuevo issue
        </button>
      </div>

      {project.issues.length === 0 ? (
        <EmptyState icon={<CircleDot size={26} />} title="Sin issues">
          Registra bugs, mejoras o tareas con «Nuevo issue». Puedes partir de una plantilla y pegar capturas en la descripción.
        </EmptyState>
      ) : shown.length === 0 ? (
        <p className="empty">Ningún issue con este estado.</p>
      ) : (
        <ul className="issue-list">
          {shown.map((i) => (
            <IssueRow key={i.id} project={project} issue={i} />
          ))}
        </ul>
      )}
      {composing && <IssueComposer group={group} projectId={project.id} onClose={() => setComposing(false)} />}
    </div>
  );
}

function IssueRow({ project, issue }: { project: Project; issue: Issue }) {
  const { group, dispatch } = useGroup();
  const comments = project.comments.filter((c) => c.issueId === issue.id).length;
  const images = issue.imageIds.length + inlineImageIds(issue.description).length;
  const labels = group.workspace.labels.filter((l) => issue.labelIds.includes(l.id));
  const open = () => navigate({ page: 'issue', groupId: group.id, projectId: project.id, issueId: issue.id });

  return (
    <li
      className={`issue-row${issue.status === 'cerrado' ? ' issue-row-done' : ''}`}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) open();
      }}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: la fila entera abre la issue con Enter; no puede ser un <button> porque contiene selectores.
      tabIndex={0}
      aria-label={`Abrir issue ${issue.title}`}
    >
      <PriorityPicker
        compact
        value={issue.priority}
        onChange={(priority) => dispatch({ type: 'issue/update', projectId: project.id, issueId: issue.id, patch: { priority } })}
      />
      <Picker
        label="Estado del issue"
        value={issue.status}
        onChange={(v) => dispatch({ type: 'issue/update', projectId: project.id, issueId: issue.id, patch: { status: v as IssueStatus } })}
        options={ISSUE_STATUSES.map((s) => ({ value: s, label: ISSUE_STATUS_LABEL[s], icon: <StatusIcon status={s} /> }))}
        trigger={<StatusIcon status={issue.status} />}
      />
      {issue.number && (
        <span className="muted issue-key">
          {group.key}-{issue.number}
        </span>
      )}
      <span className="issue-title">{issue.title}</span>
      <span className="label-row issue-labels">
        {labels.map((l) => (
          <LabelChip key={l.id} label={l} />
        ))}
      </span>
      {images > 0 && (
        <span className="meta-chip" title="Imágenes">
          <ImageIcon size={12} /> {images}
        </span>
      )}
      {comments > 0 && (
        <span className="meta-chip" title="Comentarios">
          <MessageSquare size={12} /> {comments}
        </span>
      )}
      <span className="issue-date">{formatShortDate(issue.createdAt)}</span>
      <AssigneePicker
        compact
        group={group}
        project={project}
        value={issue.assigneeId}
        onChange={(assigneeId) => dispatch({ type: 'issue/update', projectId: project.id, issueId: issue.id, patch: { assigneeId } })}
      />
    </li>
  );
}
