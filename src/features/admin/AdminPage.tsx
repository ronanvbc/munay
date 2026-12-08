import { Download, Pencil, Plus, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { PALETTE } from '../../../shared/logic';
import { can } from '../../../shared/permissions';
import type { AdminOverview, AdminUser, Id } from '../../../shared/types';
import { api, errorMessage } from '../../lib/api';
import { ColorPicker, EditableText } from '../../components/Editable';
import { Modal } from '../../components/Modal';
import { Avatar, EmptyState } from '../../components/ui';
import { formatDateTime, formatRelative, today } from '../../lib/format';
import { downloadFile, toCsv } from '../../lib/io';
import { useStore } from '../../lib/store';
import { GroupBadge } from '../../components/GroupBadge';
import { PageHeader } from '../../components/PageHeader';
import { PasswordInput } from '../../components/PasswordInput';
import { AgentSettings } from './AgentSettings';

type Tab = 'usuarios' | 'grupos' | 'auditoria' | 'agente';

/** `/admin?seccion=agente` abre directamente esa pestaña (enlace desde la pantalla del agente). */
const initialTab = (): Tab => (new URLSearchParams(location.search).get('seccion') === 'agente' ? 'agente' : 'usuarios');

export function AdminPage() {
  const { t: ta } = useTranslation('agent');
  const { me, data, setError } = useStore();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [editing, setEditing] = useState<AdminUser | 'nuevo' | null>(null);
  const [newGroup, setNewGroup] = useState(false);

  const load = useCallback(async () => {
    try {
      setOverview(await api.get<AdminOverview>('/api/admin/overview'));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [setError]);

  // Se recarga cuando cambia el directorio (aquí o desde la sesión de otro administrador).
  // biome-ignore lint/correctness/useExhaustiveDependencies: los usuarios y grupos son el disparador de la recarga.
  useEffect(() => {
    void load();
  }, [load, data.users, data.groups.length]);

  if (!can(me, 'admin.console')) return <EmptyState icon={<ShieldCheck size={28} />} title="Solo para administradores" />;
  if (!overview) return <div className="splash">Cargando…</div>;

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <div className="page">
      <PageHeader title="Administración" icon={<ShieldCheck size={18} className="muted" />}>
        <div className="segmented" role="tablist" aria-label="Sección">
          {(
            [
              ['usuarios', `Usuarios ${overview.users.length}`],
              ['grupos', `Grupos ${overview.groups.length}`],
              ['auditoria', 'Auditoría'],
              ['agente', ta(($) => $.settings.tab)],
            ] as [Tab, string][]
          ).map(([t, label]) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
              {label}
            </button>
          ))}
        </div>
        {tab === 'usuarios' && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing('nuevo')}>
            <UserPlus size={14} /> Nuevo usuario
          </button>
        )}
        {tab === 'grupos' && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setNewGroup(true)}>
            <Plus size={14} /> Nuevo grupo
          </button>
        )}
      </PageHeader>
      <div className="page-body">
        {tab !== 'agente' && (
          <p className="notice">
            Cada persona solo ve los grupos a los que pertenece. Los administradores ven y gestionan todos. El servidor aplica esta regla en cada petición.
          </p>
        )}
        {tab === 'agente' && <AgentSettings />}

        {tab === 'usuarios' && (
          <table className="table">
            <thead>
              <tr>
                <th>Persona</th>
                <th>Rol</th>
                <th>Grupos</th>
                <th>Estado</th>
                <th aria-label="Acciones" />
              </tr>
            </thead>
            <tbody>
              {overview.users.map((u) => (
                <tr key={u.id} className={u.active ? '' : 'row-inactive'}>
                  <td>
                    <span className="person">
                      <Avatar user={u} size={26} />
                      <span>
                        <strong>{u.name}</strong>
                        <span className="muted"> @{u.username}</span>
                      </span>
                    </span>
                  </td>
                  <td>{u.isAdmin ? <span className="badge badge-accent">Administrador</span> : <span className="muted">Miembro</span>}</td>
                  <td>
                    <span className="label-row">
                      {u.groupIds.map((gid) => {
                        const g = overview.groups.find((x) => x.id === gid);
                        return g ? (
                          <span key={gid} className="label-chip">
                            <GroupBadge group={g} size={12} /> {g.name}
                          </span>
                        ) : null;
                      })}
                      {u.groupIds.length === 0 && <span className="muted">Ninguno</span>}
                    </span>
                  </td>
                  <td>{u.active ? 'Activo' : <span className="muted">Desactivado</span>}</td>
                  <td className="cell-actions">
                    <button type="button" className="icon-btn icon-btn-sm" aria-label={`Editar ${u.name}`} onClick={() => setEditing(u)}>
                      <Pencil size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'grupos' && (
          <table className="table">
            <thead>
              <tr>
                <th>Grupo</th>
                <th>Color</th>
                <th>Miembros</th>
                <th>Proyectos</th>
                <th aria-label="Acciones" />
              </tr>
            </thead>
            <tbody>
              {overview.groups.map((g) => (
                <tr key={g.id}>
                  <td>
                    <span className="person">
                      <GroupBadge group={g} size={22} />
                      <EditableText
                        value={g.name}
                        label={`Nombre del grupo ${g.name}`}
                        onCommit={(name) => void run(() => api.patch(`/api/admin/groups/${g.id}`, { name }))}
                      />
                      <span className="muted issue-key" title="Clave del grupo: aparece en las direcciones (/grupo/GEN) y en los números de issue (GEN-12)">
                        <EditableText
                          value={g.key}
                          label={`Clave del grupo ${g.name}`}
                          onCommit={(key) => void run(() => api.patch(`/api/admin/groups/${g.id}`, { key }))}
                        />
                      </span>
                    </span>
                  </td>
                  <td>
                    <ColorPicker
                      value={g.color}
                      label={`Color de ${g.name}`}
                      onChange={(color) => void run(() => api.patch(`/api/admin/groups/${g.id}`, { color }))}
                    />
                  </td>
                  <td>{g.memberIds.length}</td>
                  <td>{g.projectCount}</td>
                  <td className="cell-actions">
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm danger"
                      aria-label={`Eliminar ${g.name}`}
                      disabled={g.projectCount > 0}
                      title={g.projectCount > 0 ? 'Solo se pueden eliminar grupos sin proyectos' : 'Eliminar grupo'}
                      onClick={() => confirm(`¿Eliminar el grupo «${g.name}»?`) && void run(() => api.del(`/api/admin/groups/${g.id}`))}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'auditoria' && (
          <>
            <div className="toolbar">
              <span className="muted">Inicios de sesión, cambios de cuentas y de grupos. Los cambios en proyectos están en el historial de cada grupo.</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  downloadFile(
                    `munay-auditoria-${today()}.csv`,
                    toCsv(
                      ['Fecha', 'Persona', 'Acción', 'Detalle'],
                      overview.audit.map((a) => [formatDateTime(a.at), a.actorName ?? '', a.action, a.detail]),
                    ),
                    'text/csv;charset=utf-8',
                  )
                }
              >
                <Download size={14} /> CSV
              </button>
            </div>
            <ol className="history">
              {overview.audit.map((a) => (
                <li key={a.id} className="history-item">
                  <Avatar name={a.actorName ?? 'Sistema'} size={22} />
                  <div className="history-body">
                    <div>
                      <strong>{a.actorName ?? 'Sistema'}</strong> <span className="history-action">{a.action.toLowerCase()}</span>
                    </div>
                    <p>{a.detail}</p>
                  </div>
                  <time title={formatDateTime(a.at)}>{formatRelative(a.at)}</time>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>

      {editing && (
        <UserModal
          user={editing === 'nuevo' ? null : editing}
          groups={overview.groups}
          isSelf={editing !== 'nuevo' && editing.id === me.id}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
      {newGroup && (
        <GroupModal
          onClose={() => setNewGroup(false)}
          onSaved={() => {
            setNewGroup(false);
            void load();
          }}
        />
      )}
    </div>
  );
}

function UserModal({
  user,
  groups,
  isSelf,
  onClose,
  onSaved,
}: {
  user: AdminUser | null;
  groups: AdminOverview['groups'];
  isSelf: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { reload } = useStore();
  const [name, setName] = useState(user?.name ?? '');
  const [username, setUsername] = useState(user?.username ?? '');
  const [password, setPassword] = useState('');
  const [isAdmin, setIsAdmin] = useState(user?.isAdmin ?? false);
  const [active, setActive] = useState(user?.active ?? true);
  const [groupIds, setGroupIds] = useState<Set<Id>>(new Set(user?.groupIds ?? []));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (user) {
        await api.patch(`/api/admin/users/${user.id}`, { name, isAdmin, active, groupIds: [...groupIds], ...(password ? { password } : {}) });
      } else {
        await api.post('/api/admin/users', { name, username, password, isAdmin, groupIds: [...groupIds] });
      }
      await reload();
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={user ? `Editar a ${user.name}` : 'Nuevo usuario'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="field-row">
          <label className="field">
            <span>Nombre</span>
            <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label className="field">
            <span>Usuario</span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={!!user}
              required
              pattern="[A-Za-z0-9._\-]{3,32}"
              title="3-32 letras, números, punto, guion o guion bajo"
            />
          </label>
        </div>
        <label className="field">
          <span>{user ? 'Nueva contraseña (opcional)' : 'Contraseña'}</span>
          <PasswordInput value={password} autoComplete="new-password" minLength={8} required={!user} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <fieldset className="field">
          <legend>Grupos</legend>
          <div className="check-grid">
            {groups.map((g) => (
              <label key={g.id} className="check">
                <input
                  type="checkbox"
                  checked={groupIds.has(g.id)}
                  onChange={() => {
                    const next = new Set(groupIds);
                    if (next.has(g.id)) next.delete(g.id);
                    else next.add(g.id);
                    setGroupIds(next);
                  }}
                />
                <GroupBadge group={g} size={14} /> {g.name}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="check">
          <input type="checkbox" checked={isAdmin} disabled={isSelf} onChange={(e) => setIsAdmin(e.target.checked)} />
          Administrador (ve y gestiona todos los grupos)
        </label>
        {user && (
          <label className="check">
            <input type="checkbox" checked={active} disabled={isSelf} onChange={(e) => setActive(e.target.checked)} />
            Cuenta activa
          </label>
        )}
        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {user ? 'Guardar' : 'Crear usuario'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function GroupModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { reload } = useStore();
  const [name, setName] = useState('');
  const [color, setColor] = useState(PALETTE[1]);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/groups', { name, color });
      await reload();
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Modal title="Nuevo grupo" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Nombre</span>
          <input data-autofocus value={name} placeholder="Ej.: Marketing" onChange={(e) => setName(e.target.value)} required />
        </label>
        <div className="field">
          <span>Color</span>
          <ColorPicker value={color} label="Color del grupo" onChange={setColor} />
        </div>
        <p className="muted">Cada grupo tiene sus propios estados, etiquetas, proyectos e historial. Añade personas desde «Usuarios».</p>
        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
            Crear grupo
          </button>
        </div>
      </form>
    </Modal>
  );
}
