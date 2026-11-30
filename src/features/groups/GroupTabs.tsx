import { CircleDot, FolderKanban } from 'lucide-react';
import type { GroupData } from '../../../shared/types';
import { href } from '../../lib/router';

/** Cambia entre el tablero de proyectos del grupo y la lista de todas sus tareas. */
export function GroupTabs({ group, current }: { group: GroupData; current: 'proyectos' | 'tareas' }) {
  const open = group.workspace.projects.reduce((n, p) => n + p.issues.filter((i) => i.status !== 'cerrado').length, 0);
  return (
    <nav className="segmented" aria-label="Secciones del grupo">
      <a
        href={href({ page: 'grupo', groupId: group.id })}
        className={current === 'proyectos' ? 'on' : ''}
        aria-current={current === 'proyectos' ? 'page' : undefined}
      >
        <FolderKanban size={13} /> Proyectos <span className="muted">{group.workspace.projects.length}</span>
      </a>
      <a
        href={href({ page: 'grupo-tareas', groupId: group.id })}
        className={current === 'tareas' ? 'on' : ''}
        aria-current={current === 'tareas' ? 'page' : undefined}
      >
        <CircleDot size={13} /> Tareas <span className="muted">{open}</span>
      </a>
    </nav>
  );
}
