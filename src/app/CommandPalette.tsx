import { CheckSquare, CircleDot, FlaskConical, FolderKanban, Inbox, Keyboard, Layers, Plus, Search, ShieldCheck, SunMoon, Target, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { GroupBadge } from '../components/GroupBadge';
import { can } from '../../shared/permissions';
import { fold } from '../lib/format';
import { navigate } from '../lib/router';
import { useStore } from '../lib/store';

interface Item {
  id: string;
  section: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  keywords?: string;
  run: () => void;
}

interface Props {
  onClose: () => void;
  onNewProject: () => void;
  onNewIssue: () => void;
  onToggleTheme: () => void;
  onShortcuts: () => void;
}

export function CommandPalette({ onClose, onNewProject, onNewIssue, onToggleTheme, onShortcuts }: Props) {
  const { data, me } = useStore();
  const { t } = useTranslation('app');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  const items = useMemo<Item[]>(() => {
    const go = (fn: () => void) => () => {
      onClose();
      fn();
    };
    const out: Item[] = [
      { id: 'new-issue', section: 'Acciones', label: 'Nuevo issue', hint: 'I', icon: <CircleDot size={15} />, run: go(onNewIssue) },
      { id: 'new', section: 'Acciones', label: 'Nuevo proyecto', hint: 'C', icon: <Plus size={15} />, run: go(onNewProject) },
      { id: 'inbox', section: 'Acciones', label: 'Ir a Inbox', hint: 'G I', icon: <Inbox size={15} />, run: go(() => navigate({ page: 'inbox' })) },
      { id: 'mine', section: 'Acciones', label: 'Ir a Mis tareas', hint: 'G M', icon: <Target size={15} />, run: go(() => navigate({ page: 'mis-tareas' })) },
      {
        id: 'projects',
        section: 'Acciones',
        label: 'Ir a Proyectos',
        hint: 'G P',
        icon: <FolderKanban size={15} />,
        run: go(() => navigate({ page: 'proyectos' })),
      },
      { id: 'views', section: 'Acciones', label: 'Ir a Vistas', hint: 'G V', icon: <Layers size={15} />, run: go(() => navigate({ page: 'vistas' })) },
      { id: 'members', section: 'Acciones', label: 'Ir a Miembros', hint: 'G E', icon: <Users size={15} />, run: go(() => navigate({ page: 'miembros' })) },
      {
        id: 'qa',
        section: 'Acciones',
        label: t(($) => $.palette.goQa),
        icon: <FlaskConical size={15} />,
        run: go(() => navigate({ page: 'automatizacion-qa' })),
      },
      { id: 'theme', section: 'Acciones', label: 'Cambiar tema claro/oscuro', icon: <SunMoon size={15} />, run: go(onToggleTheme) },
      { id: 'keys', section: 'Acciones', label: 'Ver atajos de teclado', hint: '?', icon: <Keyboard size={15} />, run: go(onShortcuts) },
    ];
    if (can(me, 'admin.console'))
      out.push({ id: 'admin', section: 'Acciones', label: 'Administración', icon: <ShieldCheck size={15} />, run: go(() => navigate({ page: 'admin' })) });
    for (const r of data.qaRepos)
      out.push({
        id: `qa-${r.id}`,
        section: t(($) => $.palette.qaRepos),
        label: r.name,
        hint: data.groups.find((g) => g.id === r.groupId)?.name,
        keywords: r.url,
        icon: <FlaskConical size={15} />,
        run: go(() => navigate({ page: 'qa-repo', repoId: r.id })),
      });
    for (const v of data.views)
      out.push({ id: `v-${v.id}`, section: 'Vistas', label: v.name, icon: <Layers size={15} />, run: go(() => navigate({ page: 'vista', viewId: v.id })) });
    for (const g of data.groups) {
      out.push({
        id: `g-${g.id}`,
        section: 'Grupos',
        label: g.name,
        icon: <GroupBadge group={g} size={15} />,
        run: go(() => navigate({ page: 'grupo', groupId: g.id })),
      });
      out.push({
        id: `gt-${g.id}`,
        section: 'Grupos',
        label: `Tareas de ${g.name}`,
        icon: <CircleDot size={15} />,
        run: go(() => navigate({ page: 'grupo-tareas', groupId: g.id })),
      });
      for (const u of data.users.filter((x) => x.active && g.memberIds.includes(x.id)))
        if (!out.some((o) => o.id === `u-${u.id}`))
          out.push({
            id: `u-${u.id}`,
            section: 'Personas',
            label: u.name,
            hint: `@${u.username}`,
            icon: <Users size={15} />,
            run: go(() => navigate({ page: 'miembros' })),
          });
      for (const p of g.workspace.projects) {
        const open = () => navigate({ page: 'proyecto', groupId: g.id, projectId: p.id });
        out.push({
          id: `p-${p.id}`,
          section: 'Proyectos',
          label: p.name,
          hint: g.name,
          keywords: p.description,
          icon: <FolderKanban size={15} />,
          run: go(open),
        });
        for (const i of p.issues)
          out.push({
            id: `i-${i.id}`,
            section: 'Issues',
            label: i.title,
            hint: p.name,
            keywords: i.description,
            icon: <CircleDot size={15} />,
            run: go(() => navigate({ page: 'issue', groupId: g.id, projectId: p.id, issueId: i.id })),
          });
        for (const a of p.activities)
          out.push({ id: `a-${a.id}`, section: 'Actividades', label: a.title, hint: p.name, icon: <CheckSquare size={15} />, run: go(open) });
      }
    }
    return out;
  }, [data, me, t, onClose, onNewProject, onNewIssue, onToggleTheme, onShortcuts]);

  const words = fold(query).split(/\s+/).filter(Boolean);
  const shown = (
    words.length
      ? items.filter((it) => words.every((w) => fold(`${it.label} ${it.hint ?? ''} ${it.keywords ?? ''}`).includes(w)))
      : items.filter((it) => it.section !== 'Issues' && it.section !== 'Actividades')
  ).slice(0, 60);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `active` es el disparador; la opción marcada se lee del DOM ya pintado.
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label="Buscar o ejecutar un comando"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === dialog.current && onClose()}
    >
      <div className="palette-search">
        <Search size={16} className="muted" />
        <input
          autoFocus
          value={query}
          placeholder="Buscar proyectos, issues, grupos o acciones…"
          aria-label="Buscar"
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((i) => Math.min(shown.length - 1, i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter' && shown[active]) {
              e.preventDefault();
              shown[active].run();
            }
          }}
        />
        <kbd>Esc</kbd>
      </div>
      <ul ref={list} className="palette-list" role="listbox" aria-label="Resultados">
        {shown.map((it, i) => (
          <li key={it.id}>
            {(i === 0 || shown[i - 1].section !== it.section) && <div className="palette-section">{it.section}</div>}
            <button
              type="button"
              role="option"
              aria-selected={i === active}
              className={`palette-item${i === active ? ' palette-item-on' : ''}`}
              onMouseMove={() => setActive(i)}
              onClick={it.run}
            >
              {it.icon}
              <span className="palette-label">{it.label}</span>
              {it.hint && <span className="palette-hint">{it.hint}</span>}
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="popover-empty">Sin resultados para «{query}»</li>}
      </ul>
    </dialog>
  );
}
