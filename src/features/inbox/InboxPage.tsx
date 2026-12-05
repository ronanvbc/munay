import { AtSign, CheckCheck, Inbox, KeyRound, MessageSquare, RefreshCw, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { NotificationKind } from '../../../shared/types';
import { EmptyState } from '../../components/ui';
import { formatDateTime, formatRelative } from '../../lib/format';
import { navigate } from '../../lib/router';
import { useStore } from '../../lib/store';
import { GroupBadge } from '../../components/GroupBadge';
import { PageHeader } from '../../components/PageHeader';
import { notificationNote, notificationText } from './notificationText';

const KIND_ICON: Record<NotificationKind, typeof AtSign> = {
  asignacion: UserPlus,
  mencion: AtSign,
  comentario: MessageSquare,
  cambio: RefreshCw,
  acceso: KeyRound,
};

export function InboxPage() {
  const { t } = useTranslation(['inbox', 'app']);
  const { data, markRead } = useStore();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const unread = data.notifications.filter((n) => !n.readAt).length;
  const shown = onlyUnread ? data.notifications.filter((n) => !n.readAt) : data.notifications;

  return (
    <div className="page">
      <PageHeader title={t(($) => $.app.nav.inbox)} icon={<Inbox size={18} className="muted" />}>
        <div className="segmented" role="group" aria-label={t(($) => $.show)}>
          <button type="button" aria-pressed={!onlyUnread} className={!onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(false)}>
            {t(($) => $.all)}
          </button>
          <button type="button" aria-pressed={onlyUnread} className={onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(true)}>
            {unread > 0 ? t(($) => $.unreadCount, { unread }) : t(($) => $.unread)}
          </button>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" disabled={!unread} onClick={() => void markRead(null)}>
          <CheckCheck size={14} /> {t(($) => $.markAllRead)}
        </button>
      </PageHeader>
      <div className="page-body">
        {shown.length === 0 ? (
          <EmptyState icon={<Inbox size={28} />} title={onlyUnread ? t(($) => $.allCaughtUp) : t(($) => $.empty)}>
            {t(($) => $.emptyBody)}
          </EmptyState>
        ) : (
          <ul className="inbox">
            {shown.map((n) => {
              const Icon = KIND_ICON[n.kind];
              const group = data.groups.find((g) => g.id === n.groupId);
              const note = notificationNote(n);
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
                    {n.readAt ? <span className="inbox-dot" aria-hidden /> : <span className="inbox-dot" role="img" aria-label={t(($) => $.unreadDot)} />}
                    <Icon size={16} className="inbox-icon" />
                    <span className="inbox-text">
                      {notificationText(n)}
                      {note && <span className="inbox-note">{note}</span>}
                    </span>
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
