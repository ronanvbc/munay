import { Search, Settings2, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { can } from '../../../shared/permissions';
import { Avatar, EmptyState } from '../../components/ui';
import { fold, formatRelative, formatShortDate } from '../../lib/format';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { GroupBadge } from '../../components/GroupBadge';
import { PageHeader } from '../../components/PageHeader';

type SortKey = 'name' | 'role' | 'joined' | 'seen';

/**
 * Directorio de las personas con las que compartes grupo (los administradores ven a todos).
 * Solo lectura: altas, roles y permisos se gestionan en Administración.
 */
export function MembersPage() {
  const { data, me } = useStore();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('name');

  const rows = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    const list = data.users
      .filter((u) => u.active)
      .filter((u) => words.every((w) => fold(`${u.name} ${u.username}`).includes(w)))
      .map((u) => ({ user: u, groups: data.groups.filter((g) => g.memberIds.includes(u.id)) }));
    const seen = (t?: number | null, online?: boolean) => (online ? Number.MAX_SAFE_INTEGER : (t ?? 0));
    list.sort((a, b) => {
      if (sort === 'role') return Number(b.user.isAdmin) - Number(a.user.isAdmin) || a.user.name.localeCompare(b.user.name);
      if (sort === 'joined') return (a.user.createdAt ?? 0) - (b.user.createdAt ?? 0);
      if (sort === 'seen') return seen(b.user.lastSeenAt, b.user.online) - seen(a.user.lastSeenAt, a.user.online);
      return a.user.name.localeCompare(b.user.name, 'es');
    });
    return list;
  }, [data, query, sort]);

  const head = (key: SortKey, label: string) => (
    <th aria-sort={sort === key ? 'ascending' : undefined}>
      <button type="button" className={`th-sort${sort === key ? ' th-sort-on' : ''}`} onClick={() => setSort(key)}>
        {label}
        {sort === key && ' ↓'}
      </button>
    </th>
  );

  return (
    <div className="page">
      <PageHeader title="Miembros" icon={<Users size={18} className="muted" />}>
        <span className="muted">{rows.length} personas</span>
        {can(me, 'user.manage') && (
          <a className="btn btn-sm" href={href({ page: 'admin' })}>
            <Settings2 size={14} /> Gestionar usuarios
          </a>
        )}
      </PageHeader>
      <div className="page-sub">
        <label className="filter-search">
          <Search size={14} className="muted" />
          <input value={query} placeholder="Buscar miembros…" aria-label="Buscar miembros" onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      <div className="page-body">
        {rows.length === 0 ? (
          <EmptyState icon={<Users size={28} />} title="Nadie coincide con la búsqueda" />
        ) : (
          <table className="table members-table">
            <thead>
              <tr>
                {head('name', 'Nombre')}
                {head('role', 'Rol')}
                {head('joined', 'Se unió')}
                <th>Grupos</th>
                {head('seen', 'Última vez')}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ user: u, groups }) => (
                <tr key={u.id}>
                  <td>
                    <span className="person">
                      <Avatar user={u} size={28} />
                      <span className="person-text">
                        <strong>
                          {u.name}
                          {u.id === me.id && <span className="muted"> (tú)</span>}
                        </strong>
                        <span className="muted">@{u.username}</span>
                      </span>
                    </span>
                  </td>
                  <td>{u.isAdmin ? <span className="badge badge-accent">Administrador</span> : <span className="muted">Miembro</span>}</td>
                  <td className="muted">{u.createdAt ? formatShortDate(u.createdAt) : '—'}</td>
                  <td>
                    <span className="label-row">
                      {groups.slice(0, 2).map((g) => (
                        <a key={g.id} className="label-chip" href={href({ page: 'grupo', groupId: g.id })}>
                          <GroupBadge group={g} size={12} /> {g.name}
                        </a>
                      ))}
                      {groups.length > 2 && (
                        <span
                          className="muted"
                          title={groups
                            .slice(2)
                            .map((g) => g.name)
                            .join(', ')}
                        >
                          +{groups.length - 2}
                        </span>
                      )}
                      {groups.length === 0 && <span className="muted">{u.isAdmin ? 'Todos (administrador)' : 'Ninguno'}</span>}
                    </span>
                  </td>
                  <td>
                    {u.online || u.id === me.id ? (
                      <span className="presence presence-on">En línea</span>
                    ) : u.lastSeenAt ? (
                      <span className="muted">{formatRelative(u.lastSeenAt)}</span>
                    ) : (
                      <span className="muted">Nunca</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
