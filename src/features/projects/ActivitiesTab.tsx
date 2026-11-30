import { ChevronRight, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ActivityPatch } from '../../../shared/logic';
import type { Activity, Project } from '../../../shared/types';
import { newId } from '../../lib/format';
import { useGroup } from '../../lib/store';
import { inlineImageIds } from '../../../shared/logic';
import { DateField, EditableText } from '../../components/Editable';
import { ImageGallery } from '../../components/content/ImageGallery';
import { AssigneePicker } from '../../components/properties';
import { RichText } from '../../components/content/RichText';

export function ActivitiesTab({ project }: { project: Project }) {
  const { dispatch } = useGroup();
  const [title, setTitle] = useState('');
  const done = project.activities.filter((a) => a.done).length;
  const total = project.activities.length;

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    dispatch({ type: 'activity/add', projectId: project.id, id: newId(), title });
    setTitle('');
  };

  return (
    <div className="tab-panel">
      {total > 0 && (
        <div
          className="progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-label={`${done} de ${total} actividades completadas`}
        >
          <div className="progress-track">
            <div className="progress-bar" style={{ width: `${(done / total) * 100}%` }} />
          </div>
          <span>
            {done}/{total} completadas
          </span>
        </div>
      )}
      <ul className="item-list">
        {project.activities.map((a) => (
          <ActivityItem key={a.id} project={project} activity={a} />
        ))}
      </ul>
      <form className="add-row" onSubmit={add}>
        <input value={title} placeholder="+ Añadir actividad…" aria-label="Título de la nueva actividad" onChange={(e) => setTitle(e.target.value)} />
        {title.trim() && (
          <button type="submit" className="btn btn-primary btn-sm">
            Añadir
          </button>
        )}
      </form>
    </div>
  );
}

function ActivityItem({ project, activity }: { project: Project; activity: Activity }) {
  const { group, dispatch } = useGroup();
  const [expanded, setExpanded] = useState(false);
  const update = (patch: ActivityPatch) => dispatch({ type: 'activity/update', projectId: project.id, activityId: activity.id, patch });

  return (
    <li className={`item${activity.done ? ' item-done' : ''}`}>
      <div className="item-row">
        <button
          type="button"
          className={`expand${expanded ? ' expand-on' : ''}`}
          aria-expanded={expanded}
          aria-label="Detalles"
          onClick={() => setExpanded(!expanded)}
        >
          <ChevronRight size={14} />
        </button>
        <input type="checkbox" className="check-round" checked={activity.done} aria-label="Completada" onChange={(e) => update({ done: e.target.checked })} />
        <EditableText className="item-title" value={activity.title} label="Título de la actividad" onCommit={(title) => update({ title })} />
        {activity.imageIds.length + inlineImageIds(activity.notes).length > 0 && (
          <span className="meta-chip">{activity.imageIds.length + inlineImageIds(activity.notes).length} img</span>
        )}
        <DateField value={activity.dueDate} label="Fecha límite" onCommit={(dueDate) => update({ dueDate })} />
        <AssigneePicker compact group={group} project={project} value={activity.assigneeId} onChange={(assigneeId) => update({ assigneeId })} />
        <button
          type="button"
          className="icon-btn icon-btn-sm danger row-action"
          aria-label="Eliminar actividad"
          onClick={() =>
            confirm(`¿Eliminar la actividad «${activity.title}»?`) && dispatch({ type: 'activity/delete', projectId: project.id, activityId: activity.id })
          }
        >
          <Trash2 size={14} />
        </button>
      </div>
      {expanded && (
        <div className="item-details">
          <RichText
            value={activity.notes}
            onCommit={(notes) => update({ notes })}
            groupId={group.id}
            label="Notas de la actividad"
            placeholder="Añade notas o capturas…"
            minRows={3}
          />
          {activity.imageIds.length > 0 && <ImageGallery projectId={project.id} target={{ kind: 'activity', id: activity.id }} imageIds={activity.imageIds} />}
        </div>
      )}
    </li>
  );
}
