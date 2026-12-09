import { CalendarDays, CheckSquare, CircleCheck, FileCheck2, MessageSquare, Plus, Zap } from 'lucide-react';
import { useState, type CSSProperties, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { coverImageId } from '../../../shared/logic';
import type { GroupData, Id, Project, User } from '../../../shared/types';
import { GroupBadge } from '../../components/GroupBadge';
import { formatDay, formatDueDay, formatPercent, newId, today } from '../../lib/format';
import { imageUrl } from '../../lib/io';
import { plainText } from '../../lib/markdown';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { AvatarStack, LabelChip, PriorityIcon, StateDot } from '../../components/ui';
import type { ListSection } from './ProjectList';
import { NewProjectModal } from './NewProjectModal';
import { buildColumns, type Column } from './columns';
import { columnTotals, issueProgress, SEGMENTS, type IssueProgress } from './progress';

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
  const [addingIn, setAddingIn] = useState<string | null>(null);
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
  // Con un grupo se escribe el nombre en la propia columna; con varios hay que elegir el grupo en el diálogo.
  const startAdding = (column: Column) => (multiple ? setNuevoEn(column.name) : setAddingIn(column.key));

  return (
    <div className="board" role="region" aria-label={t(($) => $.board.label)}>
      {columns.map((column, index) => {
        const items = sections.flatMap(({ group, projects }) => {
          const stateId = column.stateByGroup.get(group.id);
          return projects.filter((p) => p.stateId === stateId).map((project) => ({ group, project }));
        });
        const accepts = drag !== null && column.stateByGroup.has(drag.groupId);
        const totals = columnTotals(items.map((i) => i.project));
        // Munay no sabe qué estado significa «terminado»: se toma el último, como en el orden por defecto.
        const isLast = index === columns.length - 1;
        const adding = addingIn === column.key;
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
              <div className="column-title">
                <StateDot color={column.color} />
                <h2>{column.name}</h2>
                <span className="count">{items.length}</span>
                <button
                  type="button"
                  className="icon-btn icon-btn-sm column-add"
                  aria-label={t(($) => $.board.newIn, { state: column.name })}
                  title={t(($) => $.board.newIn, { state: column.name })}
                  onClick={() => startAdding(column)}
                >
                  <Plus size={14} />
                </button>
              </div>
              <p className="column-summary">
                {t(($) => $.board.projects, { count: totals.projects })}
                {totals.issues > 0 && (
                  <>
                    {' · '}
                    {isLast
                      ? t(($) => $.board.completedPercent, { percent: formatPercent(totals.closedFraction) })
                      : t(($) => $.board.issues, { count: totals.issues })}
                  </>
                )}
              </p>
            </header>
            <div className="column-body">
              {items.map(({ group, project }) => (
                <ProjectCard
                  key={project.id}
                  group={group}
                  project={project}
                  stateColor={column.color}
                  showGroup={multiple}
                  dragging={drag?.projectId === project.id}
                  canDrop={drag !== null && drag.groupId === group.id && drag.projectId !== project.id}
                  onDragStart={() => setDrag({ groupId: group.id, projectId: project.id })}
                  onDragEnd={endDrag}
                  onDropBefore={() => drop(column, project.id)}
                />
              ))}
              {items.length === 0 &&
                !adding &&
                (drag && !accepts ? (
                  <p className="column-empty">{t(($) => $.board.stateMissing)}</p>
                ) : filtered ? (
                  <p className="column-empty">{t(($) => $.board.noMatches)}</p>
                ) : (
                  <div className="column-empty column-empty-rich">
                    <FileCheck2 size={26} className="muted" />
                    <strong>{t(($) => $.board.emptyTitle, { state: column.name })}</strong>
                    <span>{t(($) => $.board.emptyHint)}</span>
                  </div>
                ))}
              {adding && !multiple && <QuickAdd group={groups[0]} column={column} onClose={() => setAddingIn(null)} />}
            </div>
            {items.length > 0 && !adding && (
              <button type="button" className="column-foot" onClick={() => startAdding(column)}>
                <Plus size={14} /> {t(($) => $.board.addProject)}
              </button>
            )}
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
  stateColor: string;
  showGroup: boolean;
  dragging: boolean;
  canDrop: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDropBefore: () => void;
}

/**
 * Tarjeta de proyecto: etiquetas y estado arriba, título, descripción, avance de issues y, al pie,
 * quién participa, la fecha de entrega y la conversación. Lo que no tiene dato no se muestra.
 */
function ProjectCard({ group, project, stateColor, showGroup, dragging, canDrop, onDragStart, onDragEnd, onDropBefore }: CardProps) {
  const { t } = useTranslation(['projects', 'common']);
  const { user } = useStore();
  const [over, setOver] = useState(false);
  const progress = issueProgress(project);
  const done = progress.phase === 'done';
  const labels = group.workspace.labels.filter((l) => project.labelIds.includes(l.id));
  // Participan el lead y los miembros, en ese orden.
  const people = [project.assigneeId, ...(project.memberIds ?? [])]
    .filter((id, i, all): id is Id => id !== null && all.indexOf(id) === i)
    .map((id) => user(id))
    .filter((u): u is User => u !== undefined);
  const cover = coverImageId(project);
  const description = done ? '' : plainText(project.description);
  const doneActivities = project.activities.filter((a) => a.done).length;
  const target = project.targetDate ?? null;
  // Vencido: la fecha de fin ya pasó y quedan issues abiertos.
  const overdue = target !== null && target < today() && !done;
  const hasBadge = done || project.priority !== 'ninguna' || progress.phase === 'started';
  const hasFoot = people.length > 0 || target !== null || project.comments.length > 0 || project.activities.length > 0;

  return (
    <a
      href={href({ page: 'proyecto', groupId: group.id, projectId: project.id })}
      className={`card${done ? ' card-done' : ''}${dragging ? ' card-dragging' : ''}${over ? ' card-drop-before' : ''}`}
      style={{ '--state': stateColor } as CSSProperties}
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
      {(showGroup || labels.length > 0 || hasBadge) && (
        <div className="card-tags">
          {showGroup && (
            <span className="card-group" title={t(($) => $.board.group, { group: group.name })}>
              <GroupBadge group={group} size={16} />
            </span>
          )}
          {labels.map((l) => (
            <LabelChip key={l.id} label={l} />
          ))}
          <span className="card-badges">
            {done ? (
              <span className="card-badge card-badge-done">
                <CircleCheck size={12} /> {t(($) => $.board.doneBadge, { count: progress.total })}
              </span>
            ) : (
              <>
                {project.priority !== 'ninguna' && (
                  <span className={`card-badge card-badge-${project.priority}`}>
                    <PriorityIcon priority={project.priority} size={12} /> {t(($) => $.common.priority[project.priority])}
                  </span>
                )}
                {progress.phase === 'started' && (
                  <span className="card-badge card-badge-started">
                    <Zap size={12} /> {t(($) => $.board.started)}
                  </span>
                )}
              </>
            )}
          </span>
        </div>
      )}
      <span className="card-title">{project.name}</span>
      {description && <p className="card-desc">{description}</p>}
      {!done && <ProgressLine progress={progress} />}
      {hasFoot && (
        <div className="card-foot">
          {people.length > 0 && <AvatarStack users={people} max={4} />}
          <span className="card-foot-meta">
            {target && (
              <span
                className={overdue ? 'overdue' : undefined}
                title={overdue ? t(($) => $.board.overdue, { date: formatDay(target) }) : t(($) => $.board.target, { date: formatDay(target) })}
              >
                <CalendarDays size={13} /> {formatDueDay(target)}
              </span>
            )}
            {project.activities.length > 0 && (
              <span title={t(($) => $.activitiesDone)}>
                <CheckSquare size={13} /> {doneActivities}/{project.activities.length}
              </span>
            )}
            {project.comments.length > 0 && (
              <span title={t(($) => $.board.comments)}>
                <MessageSquare size={13} /> {project.comments.length}
              </span>
            )}
          </span>
        </div>
      )}
    </a>
  );
}

/** Avance de issues: «0 de 17 issues · 0 %» con la barra apagada, o la barra con «60 % · 4/10 issues». */
function ProgressLine({ progress }: { progress: IssueProgress }) {
  const { t } = useTranslation('projects');
  if (progress.phase === 'empty') return <p className="card-progress card-progress-idle">{t(($) => $.board.noIssues)}</p>;
  const percent = formatPercent(progress.fraction);
  const label = t(($) => $.board.progress, { percent, done: progress.closed, total: progress.total });
  const bar = (
    <span className="segments" role="img" aria-label={label} title={label} style={{ '--fill': `${(progress.filled / SEGMENTS) * 100}%` } as CSSProperties} />
  );
  if (progress.phase === 'idle') {
    return (
      <div className="card-progress card-progress-idle">
        <span>{t(($) => $.board.progressIdle, { count: progress.total, percent })}</span>
        {bar}
      </div>
    );
  }
  return (
    <div className="card-progress">
      {bar}
      <span>
        <strong>{percent}</strong> · {t(($) => $.board.progressStarted, { closed: progress.closed, count: progress.total })}
      </span>
    </div>
  );
}

/** Alta rápida en un solo grupo: basta con escribir el nombre. Enter crea y deja escribir el siguiente. */
function QuickAdd({ group, column, onClose }: { group: GroupData; column: Column; onClose: () => void }) {
  const { t } = useTranslation('projects');
  const { dispatch } = useStore();
  const [name, setName] = useState('');
  const stateId = column.stateByGroup.get(group.id);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim() && stateId) dispatch(group.id, { type: 'project/create', id: newId(), name, stateId });
    setName('');
  };

  return (
    <form className="quick-add" onSubmit={submit}>
      <input
        autoFocus
        value={name}
        placeholder={t(($) => $.board.newInPlaceholder, { state: column.name })}
        aria-label={t(($) => $.board.newInName, { state: column.name })}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => !name.trim() && onClose()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      />
    </form>
  );
}
