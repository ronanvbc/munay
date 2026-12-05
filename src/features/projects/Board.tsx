import { CalendarDays, CheckSquare, MessageSquare, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { coverImageId } from '../../../shared/logic';
import type { GroupData, Id, Project } from '../../../shared/types';
import { GroupBadge } from '../../components/GroupBadge';
import { formatDay, formatRelative, newId, today } from '../../lib/format';
import { imageUrl } from '../../lib/io';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { Avatar, LabelChip, PriorityIcon, StateDot } from '../../components/ui';
import type { ListSection } from './ProjectList';
import { NewProjectModal } from './NewProjectModal';
import { buildColumns, type Column } from './columns';

interface Drag {
  groupId: Id;
  projectId: Id;
}

/**
 * Tablero de proyectos de uno o varios grupos. `sections` trae ya los proyectos filtrados; al soltar se
 * mueve el proyecto dentro de su propio grupo, porque cada grupo tiene sus estados.
 */
export function Board({ sections, filtered }: { sections: ListSection[]; filtered: boolean }) {
  const { t } = useTranslation('projects');
  const { dispatch } = useStore();
  const [drag, setDrag] = useState<Drag | null>(null);
  const [overColumn, setOverColumn] = useState<string | null>(null);
  const [nuevoEn, setNuevoEn] = useState<string | null>(null);
  const groups = sections.map((s) => s.group);
  const columns = buildColumns(groups);
  const multiple = groups.length > 1;

  const endDrag = () => {
    setDrag(null);
    setOverColumn(null);
  };
  const drop = (column: Column, beforeProjectId: Id | null) => {
    const stateId = drag && column.stateByGroup.get(drag.groupId);
    if (drag && stateId) dispatch(drag.groupId, { type: 'project/move', projectId: drag.projectId, stateId, beforeProjectId });
    endDrag();
  };

  return (
    <div className="board" role="region" aria-label={t(($) => $.board.label)}>
      {columns.map((column) => {
        const items = sections.flatMap(({ group, projects }) => {
          const stateId = column.stateByGroup.get(group.id);
          return projects.filter((p) => p.stateId === stateId).map((project) => ({ group, project }));
        });
        const accepts = drag !== null && column.stateByGroup.has(drag.groupId);
        return (
          <section
            key={column.key}
            className={`column${overColumn === column.key ? ' column-over' : ''}${drag && !accepts ? ' column-blocked' : ''}`}
            aria-label={column.name}
            onDragOver={(e) => {
              if (!accepts) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              setOverColumn(column.key);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverColumn(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop(column, null);
            }}
          >
            <header className="column-header">
              <StateDot color={column.color} />
              <h2>{column.name}</h2>
              <span className="count">{items.length}</span>
              {multiple ? (
                <button
                  type="button"
                  className="icon-btn icon-btn-sm column-add"
                  aria-label={t(($) => $.board.newIn, { state: column.name })}
                  title={t(($) => $.board.newIn, { state: column.name })}
                  onClick={() => setNuevoEn(column.name)}
                >
                  <Plus size={14} />
                </button>
              ) : (
                <QuickAdd group={groups[0]} column={column} />
              )}
            </header>
            <div className="column-body">
              {items.map(({ group, project }) => (
                <ProjectCard
                  key={project.id}
                  group={group}
                  project={project}
                  showGroup={multiple}
                  dragging={drag?.projectId === project.id}
                  canDrop={drag !== null && drag.groupId === group.id && drag.projectId !== project.id}
                  onDragStart={() => setDrag({ groupId: group.id, projectId: project.id })}
                  onDragEnd={endDrag}
                  onDropBefore={() => drop(column, project.id)}
                />
              ))}
              {items.length === 0 && (
                <p className="column-empty">
                  {drag && !accepts ? t(($) => $.board.stateMissing) : filtered ? t(($) => $.board.noMatches) : t(($) => $.board.dropHere)}
                </p>
              )}
            </div>
          </section>
        );
      })}
      {nuevoEn !== null && <NewProjectModal stateName={nuevoEn} onClose={() => setNuevoEn(null)} />}
    </div>
  );
}

interface CardProps {
  group: GroupData;
  project: Project;
  showGroup: boolean;
  dragging: boolean;
  canDrop: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDropBefore: () => void;
}

function ProjectCard({ group, project, showGroup, dragging, canDrop, onDragStart, onDragEnd, onDropBefore }: CardProps) {
  const { t } = useTranslation(['projects', 'common']);
  const { user } = useStore();
  const [over, setOver] = useState(false);
  const doneActivities = project.activities.filter((a) => a.done).length;
  const closedIssues = project.issues.filter((i) => i.status === 'cerrado').length;
  const openIssues = project.issues.length - closedIssues;
  const labels = group.workspace.labels.filter((l) => project.labelIds.includes(l.id));
  const assignee = user(project.assigneeId);
  const cover = coverImageId(project);
  const tasks = project.activities.length + project.issues.length;
  const finished = tasks > 0 && doneActivities + closedIssues === tasks;
  const target = project.targetDate ?? null;
  // Vencido: la fecha de fin ya pasó y queda trabajo pendiente.
  const overdue = target !== null && target < today() && !finished;

  return (
    <a
      href={href({ page: 'proyecto', groupId: group.id, projectId: project.id })}
      className={`card${dragging ? ' card-dragging' : ''}${over ? ' card-drop-before' : ''}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', project.id);
        e.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => {
        // Si el proyecto arrastrado es de otro grupo, decide la columna (el evento sigue hacia ella).
        if (!canDrop) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!canDrop) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        onDropBefore();
      }}
    >
      {cover && <img className="card-cover" src={imageUrl(cover)} alt="" loading="lazy" draggable={false} />}
      <div className="card-top">
        {showGroup && (
          <span className="card-group" title={t(($) => $.board.group, { group: group.name })}>
            <GroupBadge group={group} size={16} />
          </span>
        )}
        <span className="card-title">{project.name}</span>
        <span className="card-icons">
          {tasks > 0 && <ProgressRing done={doneActivities + closedIssues} total={tasks} />}
          <PriorityIcon priority={project.priority} />
          {assignee ? <Avatar user={assignee} size={20} /> : <span className="avatar-placeholder" title={t(($) => $.common.unassigned)} />}
        </span>
      </div>
      {labels.length > 0 && (
        <div className="label-row">
          {labels.map((l) => (
            <LabelChip key={l.id} label={l} />
          ))}
        </div>
      )}
      <div className="card-meta">
        <span title={openIssues ? t(($) => $.board.openOf, { open: openIssues, total: project.issues.length }) : t(($) => $.board.issuesHint)}>
          {t(($) => $.board.issues, { count: project.issues.length })}
        </span>
        {project.activities.length > 0 && (
          <span title={t(($) => $.activitiesDone)}>
            <CheckSquare size={12} /> {doneActivities}/{project.activities.length}
          </span>
        )}
        {project.comments.length > 0 && (
          <span title={t(($) => $.board.comments)}>
            <MessageSquare size={12} /> {project.comments.length}
          </span>
        )}
        {target && (
          <span
            className={overdue ? 'overdue' : undefined}
            title={overdue ? t(($) => $.board.overdue, { date: formatDay(target) }) : t(($) => $.board.target, { date: formatDay(target) })}
          >
            <CalendarDays size={12} /> {formatDay(target)}
          </span>
        )}
        <span className="card-time" title={t(($) => $.board.updated)}>
          {formatRelative(project.updatedAt)}
        </span>
      </div>
    </a>
  );
}

/** Anillo de avance: actividades hechas e issues cerrados sobre el total. */
function ProgressRing({ done, total }: { done: number; total: number }) {
  const { t } = useTranslation('projects');
  const r = 6;
  const length = 2 * Math.PI * r;
  const label = t(($) => $.board.progress, { percent: Math.round((done / total) * 100), done, total });
  return (
    <svg className={`progress-ring${done === total ? ' progress-ring-done' : ''}`} width={16} height={16} viewBox="0 0 16 16" role="img" aria-label={label}>
      <title>{label}</title>
      <circle cx="8" cy="8" r={r} fill="none" stroke="var(--border-strong)" strokeWidth="2" />
      <circle
        cx="8"
        cy="8"
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={`${(length * done) / total} ${length}`}
        transform="rotate(-90 8 8)"
      />
    </svg>
  );
}

/** Alta rápida en un solo grupo: basta con escribir el nombre. */
function QuickAdd({ group, column }: { group: GroupData; column: Column }) {
  const { t } = useTranslation('projects');
  const { dispatch } = useStore();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const stateId = column.stateByGroup.get(group.id);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim() && stateId) dispatch(group.id, { type: 'project/create', id: newId(), name, stateId });
    setName('');
  };

  return (
    <>
      <button
        type="button"
        className="icon-btn icon-btn-sm column-add"
        aria-label={t(($) => $.board.newIn, { state: column.name })}
        title={t(($) => $.board.newIn, { state: column.name })}
        onClick={() => setOpen(true)}
      >
        <Plus size={14} />
      </button>
      {open && (
        <form className="quick-add" onSubmit={submit}>
          <input
            autoFocus
            value={name}
            placeholder={t(($) => $.board.newInPlaceholder, { state: column.name })}
            aria-label={t(($) => $.board.newInName, { state: column.name })}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => !name.trim() && setOpen(false)}
            onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          />
        </form>
      )}
    </>
  );
}
