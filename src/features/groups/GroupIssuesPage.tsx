import { CircleDot, Lock, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ISSUE_STATUS_LABEL, ISSUE_STATUSES, PRIORITIES } from '../../../shared/logic';
import type { GroupData, IssueStatus } from '../../../shared/types';
import { IssueComposer } from '../issues/IssueComposer';
import { StatusIcon } from '../issues/StatusIcon';
import { Avatar, EmptyState, PriorityIcon } from '../../components/ui';
import { fold, formatRelative } from '../../lib/format';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { GroupBadge } from '../../components/GroupBadge';
import { PageHeader } from '../../components/PageHeader';
import { GroupTabs } from './GroupTabs';

type Filter = 'abiertos' | IssueStatus | 'todos';

/** Todas las tareas (issues) de un grupo, de todos sus proyectos, en una sola lista. */
export function GroupIssuesPage({ groupId }: { groupId: string }) {
  const { data } = useStore();
  const group = data.groups.find((g) => g.id === groupId);
  if (!group)
    return (
      <EmptyState icon={<Lock size={28} />} title="Grupo no disponible">
        No existe o no perteneces a él.
      </EmptyState>
    );
  return <GroupIssues key={group.id} group={group} />;
}

function GroupIssues({ group }: { group: GroupData }) {
  const { user } = useStore();
  const [filter, setFilter] = useState<Filter>('abiertos');
  const [text, setText] = useState('');
  const [composing, setComposing] = useState(false);

  const all = useMemo(() => group.workspace.projects.flatMap((p) => p.issues.map((i) => ({ p, i }))), [group]);
  const count = (f: Filter) => all.filter(({ i }) => (f === 'todos' ? true : f === 'abiertos' ? i.status !== 'cerrado' : i.status === f)).length;
  const words = fold(text).split(/\s+/).filter(Boolean);
  const shown = all
    .filter(({ i }) => (filter === 'todos' ? true : filter === 'abiertos' ? i.status !== 'cerrado' : i.status === filter))
    .filter(({ p, i }) => words.every((w) => fold(`${i.title} ${group.key}-${i.number ?? ''} ${i.externalId ?? ''} ${p.name}`).includes(w)))
    .sort(
      (a, b) =>
        ISSUE_STATUSES.indexOf(a.i.status) - ISSUE_STATUSES.indexOf(b.i.status) ||
        PRIORITIES.indexOf(b.i.priority) - PRIORITIES.indexOf(a.i.priority) ||
        b.i.createdAt - a.i.createdAt,
    );

  return (
    <div className="page">
      <PageHeader title={group.name} icon={<GroupBadge group={group} size={22} />}>
        <GroupTabs group={group} current="tareas" />
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setComposing(true)} disabled={!group.workspace.projects.length}>
          <Plus size={14} /> Nuevo issue
        </button>
      </PageHeader>
      <div className="page-sub">
        <label className="filter-search">
          <CircleDot size={14} className="muted" />
          <input value={text} placeholder="Buscar tareas…" aria-label="Buscar tareas" onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="chips" role="group" aria-label="Filtrar por estado">
          {(['abiertos', ...ISSUE_STATUSES, 'todos'] as Filter[]).map((f) => (
            <button key={f} type="button" className={`chip${filter === f ? ' chip-on' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f !== 'todos' && f !== 'abiertos' && <StatusIcon status={f} />}
              {f === 'todos' ? 'Todos' : f === 'abiertos' ? 'Pendientes' : ISSUE_STATUS_LABEL[f]} <span className="muted">{count(f)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="page-body page-body-flush">
        {shown.length === 0 ? (
          <EmptyState icon={<CircleDot size={28} />} title={all.length ? 'Nada con estos filtros' : 'Este grupo aún no tiene issues'}>
            {all.length ? 'Prueba con otro estado o borra la búsqueda.' : 'Créalos desde un proyecto o con la tecla I.'}
          </EmptyState>
        ) : (
          <div className="list">
            {shown.map(({ p, i }) => {
              const assignee = user(i.assigneeId);
              return (
                <a key={i.id} className="list-row" href={href({ page: 'issue', groupId: group.id, projectId: p.id, issueId: i.id })}>
                  <PriorityIcon priority={i.priority} />
                  <StatusIcon status={i.status} />
                  {i.number && (
                    <span className="muted issue-key" title={i.externalId ? `Código de origen: ${i.externalId}` : undefined}>
                      {group.key}-{i.number}
                    </span>
                  )}
                  <span className="list-title">{i.title}</span>
                  <span className="muted list-context">{p.name}</span>
                  <time className="muted" title="Creado">
                    {formatRelative(i.createdAt)}
                  </time>
                  {assignee ? <Avatar user={assignee} size={20} /> : <span className="avatar-placeholder" title="Sin responsable" />}
                </a>
              );
            })}
          </div>
        )}
      </div>
      {composing && <IssueComposer group={group} onClose={() => setComposing(false)} />}
    </div>
  );
}
