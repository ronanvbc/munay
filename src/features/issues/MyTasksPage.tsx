import { CheckSquare, CircleDot, FolderKanban, Target } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from './StatusIcon';
import { EmptyState, PriorityIcon, StateDot } from '../../components/ui';
import { formatDay, today as todayIso } from '../../lib/format';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { GroupBadge } from '../../components/GroupBadge';
import { PageHeader } from '../../components/PageHeader';

type Tab = 'proyectos' | 'issues' | 'actividades';

const TABS: Tab[] = ['issues', 'actividades', 'proyectos'];

export function MyTasksPage() {
  const { t } = useTranslation(['issues', 'app', 'common']);
  const { data, me } = useStore();
  const [tab, setTab] = useState<Tab>('issues');

  const projects = data.groups.flatMap((g) => g.workspace.projects.filter((p) => p.assigneeId === me.id).map((p) => ({ g, p })));
  const issues = data.groups.flatMap((g) =>
    g.workspace.projects.flatMap((p) => p.issues.filter((i) => i.assigneeId === me.id && i.status !== 'cerrado').map((i) => ({ g, p, i }))),
  );
  const activities = data.groups.flatMap((g) =>
    g.workspace.projects.flatMap((p) => p.activities.filter((a) => a.assigneeId === me.id && !a.done).map((a) => ({ g, p, a }))),
  );
  activities.sort((x, y) => (x.a.dueDate ?? '9999').localeCompare(y.a.dueDate ?? '9999'));
  const counts: Record<Tab, number> = { proyectos: projects.length, issues: issues.length, actividades: activities.length };
  // Hoy en la hora local (toISOString() daba el día UTC: en Lima, mañana a partir de las 19:00).
  const today = todayIso();

  return (
    <div className="page">
      <PageHeader title={t(($) => $.app.nav.myTasks)} icon={<Target size={18} className="muted" />}>
        <div className="segmented" role="tablist" aria-label={t(($) => $.myTasks.tabsLabel)}>
          {TABS.map((item) => (
            <button key={item} type="button" role="tab" aria-selected={tab === item} className={tab === item ? 'on' : ''} onClick={() => setTab(item)}>
              {t(($) => $.myTasks.tabs[item])} <span className="muted">{counts[item]}</span>
            </button>
          ))}
        </div>
      </PageHeader>
      <div className="page-body">
        {counts[tab] === 0 && (
          <EmptyState icon={<Target size={28} />} title={t(($) => $.myTasks.emptyTitle)}>
            {t(($) => $.myTasks.emptyBody)}
          </EmptyState>
        )}
        <div className="list">
          {tab === 'issues' &&
            issues.map(({ g, p, i }) => (
              <a key={i.id} className="list-row" href={href({ page: 'issue', groupId: g.id, projectId: p.id, issueId: i.id })}>
                <PriorityIcon priority={i.priority} />
                <StatusIcon status={i.status} />
                <span className="list-title">{i.title}</span>
                <span className="muted list-context">
                  <CircleDot size={12} /> {t(($) => $.common.issueStatus[i.status])} · {p.name}
                </span>
                <span className="inbox-group">
                  <GroupBadge group={g} size={14} /> {g.name}
                </span>
              </a>
            ))}
          {tab === 'actividades' &&
            activities.map(({ g, p, a }) => (
              <a key={a.id} className="list-row" href={href({ page: 'proyecto', groupId: g.id, projectId: p.id })}>
                <CheckSquare size={14} className="muted" />
                <span className="list-title">{a.title}</span>
                <span className={`list-context ${a.dueDate && a.dueDate < today ? 'overdue' : 'muted'}`}>
                  {a.dueDate ? t(($) => $.myTasks.due, { date: formatDay(a.dueDate) }) : t(($) => $.myTasks.noDate)} · {p.name}
                </span>
                <span className="inbox-group">
                  <GroupBadge group={g} size={14} /> {g.name}
                </span>
              </a>
            ))}
          {tab === 'proyectos' &&
            projects.map(({ g, p }) => {
              const state = g.workspace.states.find((s) => s.id === p.stateId);
              return (
                <a key={p.id} className="list-row" href={href({ page: 'proyecto', groupId: g.id, projectId: p.id })}>
                  <PriorityIcon priority={p.priority} />
                  <FolderKanban size={14} className="muted" />
                  <span className="list-title">{p.name}</span>
                  <span className="muted list-context">
                    <StateDot color={state?.color} /> {state?.name}
                  </span>
                  <span className="inbox-group">
                    <GroupBadge group={g} size={14} /> {g.name}
                  </span>
                </a>
              );
            })}
        </div>
      </div>
    </div>
  );
}
