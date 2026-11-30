import {
  Bookmark,
  ChevronDown,
  ChevronRight,
  CircleDot,
  FolderKanban,
  Inbox,
  Keyboard,
  Layers,
  LogOut,
  Moon,
  Search,
  ShieldCheck,
  SquarePen,
  Sun,
  Target,
  UserRound,
  Users,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { originOf, type Origin } from './theme';
import type { GroupData } from '../../shared/types';
import { GroupBadge } from '../components/GroupBadge';
import { readPref, writePref } from '../lib/prefs';
import { can } from '../../shared/permissions';
import { href, type Route } from '../lib/router';
import { useStore } from '../lib/store';
import { Avatar, Popover } from '../components/ui';

interface Props {
  route: Route;
  theme: 'dark' | 'light';
  onToggleTheme: (origin?: Origin) => void;
  onSearch: () => void;
  onNewProject: () => void;
  onShortcuts: () => void;
  onProfile: () => void;
}

export function Sidebar({ route, theme, onToggleTheme, onSearch, onNewProject, onShortcuts, onProfile }: Props) {
  const { data, me, logout, live } = useStore();
  const unread = data.notifications.filter((n) => !n.readAt).length;
  const myOpen = data.groups.reduce(
    (n, g) =>
      n +
      g.workspace.projects.reduce(
        (m, p) =>
          m +
          p.issues.filter((i) => i.assigneeId === me.id && i.status !== 'cerrado').length +
          p.activities.filter((a) => a.assigneeId === me.id && !a.done).length,
        0,
      ),
    0,
  );
  const totalProjects = data.groups.reduce((n, g) => n + g.workspace.projects.length, 0);
  const activeGroup = 'groupId' in route ? route.groupId : null;
  const admin = can(me, 'admin.console');

  return (
    <aside className="sidebar" aria-label="Navegación">
      <div className="sb-top">
        <UserMenu theme={theme} onToggleTheme={onToggleTheme} onShortcuts={onShortcuts} onProfile={onProfile} onLogout={() => void logout()} />
        <button type="button" className="icon-btn" title="Buscar (Ctrl K)" aria-label="Buscar" onClick={onSearch}>
          <Search size={16} />
        </button>
        <button type="button" className="icon-btn sb-new" title="Nuevo proyecto (C)" aria-label="Nuevo proyecto" onClick={onNewProject}>
          <SquarePen size={15} />
        </button>
      </div>

      <nav className="sb-nav" aria-label="Personal">
        <NavItem to={{ page: 'inbox' }} active={route.page === 'inbox'} icon={<Inbox size={16} />} label="Inbox" badge={unread || undefined} />
        <NavItem
          to={{ page: 'mis-tareas' }}
          active={route.page === 'mis-tareas'}
          icon={<Target size={16} />}
          label="Mis tareas"
          badge={myOpen || undefined}
          quiet
        />
      </nav>

      <Section id="workspace" title="Espacio de trabajo">
        <NavItem
          to={{ page: 'proyectos' }}
          active={route.page === 'proyectos'}
          icon={<FolderKanban size={16} />}
          label="Proyectos"
          badge={totalProjects || undefined}
          quiet
        />
        <NavItem
          to={{ page: 'vistas' }}
          active={route.page === 'vistas'}
          icon={<Layers size={16} />}
          label="Vistas"
          badge={data.views.length || undefined}
          quiet
        />
        <NavItem to={{ page: 'miembros' }} active={route.page === 'miembros'} icon={<Users size={16} />} label="Miembros" />
        {admin && <NavItem to={{ page: 'admin' }} active={route.page === 'admin'} icon={<ShieldCheck size={16} />} label="Administración" />}
      </Section>

      {data.views.length > 0 && (
        <Section id="favoritos" title="Tus vistas">
          {data.views.map((v) => (
            <NavItem
              key={v.id}
              to={{ page: 'vista', viewId: v.id }}
              active={route.page === 'vista' && route.viewId === v.id}
              icon={<Bookmark size={15} />}
              label={v.name}
            />
          ))}
        </Section>
      )}

      <Section id="grupos" title={admin ? 'Todos los grupos' : 'Tus grupos'}>
        {data.groups.length === 0 && <p className="sb-hint">Aún no perteneces a ningún grupo. Pide a un administrador que te añada.</p>}
        {data.groups.map((g) => (
          <GroupNav key={g.id} group={g} route={route} active={activeGroup === g.id} single={data.groups.length === 1} />
        ))}
      </Section>

      <div className="sb-footer">
        <span className={`live${live ? ' live-on' : ''}`} title={live ? 'Recibiendo cambios en tiempo real' : 'Reconectando…'}>
          {live ? 'En vivo' : 'Sin conexión'}
        </span>
        <button type="button" className="sb-help" onClick={onShortcuts} title="Atajos de teclado (?)">
          <Keyboard size={14} /> Atajos
        </button>
      </div>
    </aside>
  );
}

/** Un grupo desplegable con sus secciones, como los equipos de la barra lateral. */
function GroupNav({ group, route, active, single }: { group: GroupData; route: Route; active: boolean; single: boolean }) {
  const [open, setOpen] = usePersistentToggle(`munay-sb-group-${group.id}`, single || active);
  const expanded = open || active;
  const openIssues = group.workspace.projects.reduce((n, p) => n + p.issues.filter((i) => i.status !== 'cerrado').length, 0);
  const onBoard = active && (route.page === 'grupo' || route.page === 'proyecto' || route.page === 'issue');
  return (
    <div className="sb-group">
      <button type="button" className={`sb-item sb-group-head${active ? ' sb-group-active' : ''}`} aria-expanded={expanded} onClick={() => setOpen(!expanded)}>
        <span className="sb-icon">
          <GroupBadge group={group} size={16} />
        </span>
        <span className="sb-label">{group.name}</span>
        <ChevronRight size={12} className={`sb-caret${expanded ? ' sb-caret-open' : ''}`} />
      </button>
      {expanded && (
        <div className="sb-group-body">
          <NavItem
            to={{ page: 'grupo', groupId: group.id }}
            active={onBoard}
            icon={<FolderKanban size={15} />}
            label="Proyectos"
            badge={group.workspace.projects.length || undefined}
            quiet
          />
          <NavItem
            to={{ page: 'grupo-tareas', groupId: group.id }}
            active={route.page === 'grupo-tareas' && active}
            icon={<CircleDot size={15} />}
            label="Tareas"
            badge={openIssues || undefined}
            quiet
          />
        </div>
      )}
    </div>
  );
}

function NavItem({ to, active, icon, label, badge, quiet }: { to: Route; active: boolean; icon: ReactNode; label: string; badge?: number; quiet?: boolean }) {
  return (
    <a href={href(to)} className={`sb-item${active ? ' sb-item-on' : ''}`} aria-current={active ? 'page' : undefined}>
      <span className="sb-icon">{icon}</span>
      <span className="sb-label">{label}</span>
      {badge !== undefined && <span className={`sb-badge${quiet ? ' sb-badge-quiet' : ''}`}>{badge}</span>}
    </a>
  );
}

/** Abierto/cerrado que se recuerda entre visitas. */
function usePersistentToggle(key: string, fallback: boolean) {
  const [open, setOpenState] = useState(() => readPref(key, fallback ? '1' : '0') === '1');
  const setOpen = (v: boolean) => {
    setOpenState(v);
    writePref(key, v ? '1' : '0');
  };
  return [open, setOpen] as const;
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [open, setOpen] = usePersistentToggle(`munay-sb-section-${id}`, true);
  return (
    <div className="sb-section">
      <button type="button" className="sb-section-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        {title} <ChevronDown size={12} className={`sb-caret${open ? ' sb-caret-open' : ''}`} />
      </button>
      {open && <div className="sb-section-body">{children}</div>}
    </div>
  );
}

function UserMenu({
  theme,
  onToggleTheme,
  onShortcuts,
  onProfile,
  onLogout,
}: {
  theme: string;
  onToggleTheme: (origin?: Origin) => void;
  onShortcuts: () => void;
  onProfile: () => void;
  onLogout: () => void;
}) {
  const { me } = useStore();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <>
      <button ref={button} type="button" className="workspace-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="brand-mark">M</span>
        <span className="workspace-name">Munay</span>
        <ChevronDown size={12} className="muted" />
      </button>
      {open && (
        <Popover anchor={button.current} onClose={() => setOpen(false)}>
          <div className="menu" role="menu">
            <div className="menu-user">
              <Avatar user={me} size={28} />
              <div>
                <strong>{me.name}</strong>
                <div className="muted">
                  @{me.username}
                  {can(me, 'admin.console') && ' · administrador'}
                </div>
              </div>
            </div>
            <button type="button" role="menuitem" className="popover-item" onClick={pick(onProfile)}>
              <UserRound size={15} /> Mi perfil
            </button>
            <button
              type="button"
              role="menuitem"
              className="popover-item"
              onClick={(e) => {
                const origin = originOf(e);
                // Cierra el menú antes de la «foto» de la transición, para que no aparezca congelado.
                flushSync(() => setOpen(false));
                onToggleTheme(origin);
              }}
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />} Tema {theme === 'dark' ? 'claro' : 'oscuro'}
            </button>
            <button type="button" role="menuitem" className="popover-item" onClick={pick(onShortcuts)}>
              <Keyboard size={15} /> Atajos de teclado
            </button>
            <button type="button" role="menuitem" className="popover-item" onClick={pick(onLogout)}>
              <LogOut size={15} /> Cerrar sesión
            </button>
          </div>
        </Popover>
      )}
    </>
  );
}
