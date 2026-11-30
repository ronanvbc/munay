import type { Id } from './types';

/**
 * Autorización compartida por cliente y servidor.
 *
 * El servidor es la autoridad: cada ruta comprueba la capacidad antes de tocar datos. El cliente
 * usa la misma tabla para ocultar lo que no puede hacer, de modo que la interfaz y la API no
 * puedan discrepar. Las capacidades con `scope: 'group'` exigen además pertenencia al grupo, que
 * se comprueba aparte (un administrador no necesita ser miembro).
 */

export type Role = 'admin' | 'member';

export interface ActorLike {
  id?: Id;
  isAdmin: boolean;
}

export type Capability =
  | 'admin.console'
  | 'user.manage'
  | 'group.manage'
  | 'group.delete'
  | 'audit.read'
  | 'group.members'
  | 'template.manage'
  | 'project.create'
  | 'project.delete'
  | 'project.members'
  | 'issue.create'
  | 'issue.delete'
  | 'image.upload'
  | 'comment.delete';

export interface CapabilityRule {
  /** Rol mínimo. `admin` significa que un miembro solo pasa por `allowAuthor`. */
  min: Role;
  /** 'workspace' no depende de pertenecer a un grupo; 'group' sí. */
  scope: 'workspace' | 'group';
  /** Permite al autor del recurso aunque no alcance el rol mínimo. */
  allowAuthor?: boolean;
  description: string;
}

export const CAPABILITIES: Record<Capability, CapabilityRule> = {
  'admin.console': { min: 'admin', scope: 'workspace', description: 'Entrar en Administración y ver la auditoría' },
  'user.manage': { min: 'admin', scope: 'workspace', description: 'Crear, editar y desactivar cuentas' },
  'group.manage': { min: 'admin', scope: 'workspace', description: 'Crear, renombrar y archivar grupos' },
  'group.delete': { min: 'admin', scope: 'workspace', description: 'Eliminar un grupo y su contenido' },
  'audit.read': { min: 'admin', scope: 'workspace', description: 'Leer la auditoría de cuentas y grupos' },
  'group.members': { min: 'member', scope: 'group', description: 'Ver miembros y asignar trabajo en el grupo' },
  'template.manage': { min: 'member', scope: 'group', description: 'Crear o editar plantillas del grupo' },
  'project.create': { min: 'member', scope: 'group', description: 'Crear proyectos' },
  'project.delete': { min: 'admin', scope: 'group', allowAuthor: true, description: 'Eliminar un proyecto' },
  'project.members': { min: 'admin', scope: 'group', allowAuthor: true, description: 'Cambiar el lead o los miembros de un proyecto' },
  'issue.create': { min: 'member', scope: 'group', description: 'Crear issues' },
  'issue.delete': { min: 'member', scope: 'group', description: 'Eliminar issues' },
  'image.upload': { min: 'member', scope: 'group', description: 'Subir imágenes al grupo' },
  'comment.delete': { min: 'admin', scope: 'group', allowAuthor: true, description: 'Eliminar un comentario propio (los administradores, cualquiera)' },
};

export interface CapabilityContext {
  /** Autor del recurso, para las capacidades con `allowAuthor`. */
  ownerId?: Id | null;
  /** Si el llamador ya sabe que el actor no pertenece al grupo, lo declara aquí. */
  isMember?: boolean;
}

export function roleOf(actor: ActorLike | null | undefined): Role | null {
  if (!actor) return null;
  return actor.isAdmin ? 'admin' : 'member';
}

/**
 * ¿Puede este actor ejercer la capacidad?
 * - Administrador: todo lo que exige `admin` o `member`.
 * - Miembro: lo que exige `member`, y lo que exige `admin` solo si es el autor del recurso.
 * - Sin actor o sin pertenencia declarada (`isMember === false` en scope de grupo): no.
 */
export function can(actor: ActorLike | null | undefined, capability: Capability, ctx: CapabilityContext = {}): boolean {
  const rule = CAPABILITIES[capability];
  if (!actor) return false;
  if (rule.scope === 'group' && ctx.isMember === false && !actor.isAdmin) return false;
  if (actor.isAdmin) return true;
  if (rule.min === 'admin') return rule.allowAuthor === true && ctx.ownerId != null && ctx.ownerId === actor.id;
  return true;
}

export function capabilitiesFor(actor: ActorLike | null | undefined): Capability[] {
  return (Object.keys(CAPABILITIES) as Capability[]).filter((capability) => can(actor, capability));
}

/** Texto para explicar un rechazo o un botón deshabilitado. */
export function explainCapability(capability: Capability): string {
  const rule = CAPABILITIES[capability];
  if (capability === 'project.members') return `${rule.description}: solo su lead o un administrador.`;
  if (rule.allowAuthor && rule.min === 'admin') return `${rule.description}: solo su autor o un administrador.`;
  return `${rule.description}: requiere ${rule.min === 'admin' ? 'ser administrador' : 'pertenecer al grupo'}.`;
}
