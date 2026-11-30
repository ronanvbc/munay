import { CheckSquare, CircleDot, FolderKanban, Target } from 'lucide-react';
import { useState } from 'react';
import { ISSUE_STATUS_LABEL } from '../../../shared/logic';
import { StatusIcon } from './StatusIcon';
import { EmptyState, PriorityIcon, StateDot } from '../../components/ui';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { GroupBadge } from '../../components/GroupBadge';
import { PageHeader } from '../../components/PageHeader';

type Tab = 'proyectos' | 'issues' | 'actividades';

export function MyTasksPage() {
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
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="page">
      <PageHeader title="Mis tareas" icon={<Target size={18} className="muted" />}>
        <div className="segmented" role="tablist" aria-label="Tipo">
          {(['issues', 'actividades', 'proyectos'] as Tab[]).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
              {t[0].toUpperCase() + t.slice(1)} <span className="muted">{counts[t]}</span>
            </button>
          ))}
        </div>
      </PageHeader>
      <div className="page-body">
        {counts[tab] === 0 && (
          <EmptyState icon={<Target size={28} />} title="Nada pendiente aquí">
            Lo que te asignen en tus grupos aparecerá en esta página.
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
                  <CircleDot size={12} /> {ISSUE_STATUS_LABEL[i.status]} · {p.name}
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
                  {a.dueDate ? `Vence ${a.dueDate}` : 'Sin fecha'} · {p.name}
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
