import { AtSign, CheckCheck, Inbox, KeyRound, MessageSquare, RefreshCw, UserPlus } from 'lucide-react';
import { useState } from 'react';
import type { NotificationKind } from '../../../shared/types';
import { EmptyState } from '../../components/ui';
import { formatDateTime, formatRelative } from '../../lib/format';
import { navigate } from '../../lib/router';
import { useStore } from '../../lib/store';
import { GroupBadge } from '../../components/GroupBadge';
import { PageHeader } from '../../components/PageHeader';

const KIND_ICON: Record<NotificationKind, typeof AtSign> = {
  asignacion: UserPlus,
  mencion: AtSign,
  comentario: MessageSquare,
  cambio: RefreshCw,
  acceso: KeyRound,
};

export function InboxPage() {
  const { data, markRead } = useStore();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const unread = data.notifications.filter((n) => !n.readAt).length;
  const shown = onlyUnread ? data.notifications.filter((n) => !n.readAt) : data.notifications;

  return (
    <div className="page">
      <PageHeader title="Inbox" icon={<Inbox size={18} className="muted" />}>
        <div className="segmented" role="group" aria-label="Mostrar">
          <button type="button" aria-pressed={!onlyUnread} className={!onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(false)}>
            Todas
          </button>
          <button type="button" aria-pressed={onlyUnread} className={onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(true)}>
            No leídas {unread > 0 && `(${unread})`}
          </button>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" disabled={!unread} onClick={() => void markRead(null)}>
          <CheckCheck size={14} /> Marcar todo como leído
        </button>
      </PageHeader>
      <div className="page-body">
        {shown.length === 0 ? (
          <EmptyState icon={<Inbox size={28} />} title={onlyUnread ? 'Todo al día' : 'Sin notificaciones'}>
            Aquí llegan las asignaciones, menciones y comentarios sobre tu trabajo.
          </EmptyState>
        ) : (
          <ul className="inbox">
            {shown.map((n) => {
              const Icon = KIND_ICON[n.kind];
              const group = data.groups.find((g) => g.id === n.groupId);
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    className={`inbox-row${n.readAt ? '' : ' inbox-unread'}`}
                    onClick={() => {
                      if (!n.readAt) void markRead([n.id]);
                      // Una solicitud de acceso se resuelve en Administración (dar de alta en el grupo).
                      if (n.kind === 'acceso') navigate({ page: 'admin' });
                      else if (n.projectId) navigate({ page: 'proyecto', groupId: n.groupId, projectId: n.projectId });
                    }}
                  >
                    {n.readAt ? <span className="inbox-dot" aria-hidden /> : <span className="inbox-dot" role="img" aria-label="No leída" />}
                    <Icon size={16} className="inbox-icon" />
                    <span className="inbox-text">{n.text}</span>
                    {group && (
                      <span className="inbox-group">
                        <GroupBadge group={group} size={14} /> {group.name}
                      </span>
                    )}
                    <time title={formatDateTime(n.createdAt)}>{formatRelative(n.createdAt)}</time>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
