import { useTranslation } from 'react-i18next';
import type { GroupData, Project } from '../../../shared/types';
import { formatRelative } from '../../lib/format';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { Avatar, LabelChip, PriorityIcon, StateDot } from '../../components/ui';

export interface ListSection {
  group: GroupData;
  projects: Project[];
}

/** Rows grouped by group (when several) and then by state, like an issue list. */
export function ProjectList({ sections, showGroup }: { sections: ListSection[]; showGroup: boolean }) {
  const { t } = useTranslation('projects');
  const { user } = useStore();
  const total = sections.reduce((n, s) => n + s.projects.length, 0);
  if (!total) return <p className="empty">{t(($) => $.list.noMatches)}</p>;

  return (
    <div className="list">
      {sections.map(({ group, projects }) =>
        projects.length === 0 ? null : (
          <div key={group.id} className="list-group">
            {showGroup && (
              <a className="list-group-head" href={href({ page: 'grupo', groupId: group.id })}>
                <span className="group-badge" style={{ background: group.color }}>
                  {group.name[0]?.toUpperCase()}
                </span>
                {group.name}
                <span className="count">{projects.length}</span>
              </a>
            )}
            {group.workspace.states.map((state) => {
              const rows = projects.filter((p) => p.stateId === state.id);
              if (!rows.length) return null;
              return (
                <section key={state.id} aria-label={state.name}>
                  <header className="list-state">
                    <StateDot color={state.color} /> {state.name} <span className="count">{rows.length}</span>
                  </header>
                  {rows.map((p) => {
                    const done = p.activities.filter((a) => a.done).length;
                    const labels = group.workspace.labels.filter((l) => p.labelIds.includes(l.id));
                    const assignee = user(p.assigneeId);
                    return (
                      <a key={p.id} className="list-row" href={href({ page: 'proyecto', groupId: group.id, projectId: p.id })}>
                        <PriorityIcon priority={p.priority} />
                        <StateDot color={state.color} />
                        <span className="list-title">{p.name}</span>
                        <span className="label-row list-labels">
                          {labels.map((l) => (
                            <LabelChip key={l.id} label={l} />
                          ))}
                        </span>
                        {p.activities.length > 0 && (
                          <span className="list-progress" title={t(($) => $.activitiesDone)}>
                            {done}/{p.activities.length}
                          </span>
                        )}
                        <span className="list-time">{formatRelative(p.updatedAt)}</span>
                        {assignee ? <Avatar user={assignee} size={20} /> : <span className="avatar-placeholder" />}
                      </a>
                    );
                  })}
                </section>
              );
            })}
          </div>
        ),
      )}
    </div>
  );
}
