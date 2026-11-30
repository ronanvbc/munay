import type { ActorLike } from './permissions';
import type { Id, Project, Workspace } from './types';

/**
 * Quién ve un proyecto: su lead (el responsable), sus miembros, quien lo creó y los administradores.
 * El resto del grupo no lo ve: el servidor lo quita del espacio de trabajo que envía y rechaza
 * cualquier acción sobre él como si no existiera.
 */
type Access = Pick<Project, 'assigneeId' | 'createdBy' | 'memberIds'>;

export function canSeeProject(p: Access, actor: ActorLike | null | undefined): boolean {
  if (!actor) return false;
  if (actor.isAdmin) return true;
  return actor.id !== undefined && (p.assigneeId === actor.id || p.createdBy === actor.id || (p.memberIds ?? []).includes(actor.id));
}

/** Lead y miembros sin repetir: el lead no se guarda también como miembro. */
export function cleanMembers(memberIds: Id[] | undefined, leadId: Id | null | undefined): Id[] {
  return [...new Set(memberIds ?? [])].filter((id) => id !== leadId);
}

/** El espacio de trabajo tal como lo ve alguien: sin los proyectos ajenos ni su historial. */
export function visibleWorkspace(ws: Workspace, actor: ActorLike): Workspace {
  if (actor.isAdmin) return ws;
  const hidden = new Set(ws.projects.filter((p) => !canSeeProject(p, actor)).map((p) => p.id));
  const known = new Set(ws.projects.map((p) => p.id));
  if (!hidden.size && ws.history.every((h) => !h.projectId || known.has(h.projectId))) return ws;
  return {
    ...ws,
    projects: ws.projects.filter((p) => !hidden.has(p.id)),
    // El historial de un proyecto eliminado tampoco se enseña: no se sabe ya quién lo veía.
    history: ws.history.filter((h) => !h.projectId || (known.has(h.projectId) && !hidden.has(h.projectId))),
  };
}
