import type { Language } from './languages';
import type { NotificationMessage } from './notify';
import type { QaRepo } from './qa';

export type Id = string;

export type Priority = 'ninguna' | 'baja' | 'media' | 'alta' | 'urgente';
export type IssueStatus = 'abierto' | 'en_progreso' | 'cerrado';

export interface ProjectState {
  id: Id;
  name: string;
  color: string;
}

export interface Label {
  id: Id;
  name: string;
  color: string;
}

export interface Activity {
  id: Id;
  title: string;
  done: boolean;
  /** ISO date (YYYY-MM-DD) or null when there is no due date. */
  dueDate: string | null;
  notes: string;
  assigneeId: Id | null;
  imageIds: Id[];
  createdAt: number;
}

export interface Issue {
  id: Id;
  title: string;
  description: string;
  status: IssueStatus;
  priority: Priority;
  assigneeId: Id | null;
  labelIds: Id[];
  imageIds: Id[];
  createdAt: number;
  /** Identifier in the tool it was imported from (p. ej. "ABC-13"), used to skip re-imports. */
  externalId?: string | null;
  /** Número dentro del grupo: con la clave del grupo forma el identificador (GEN-12). */
  number?: number;
  /** Quién la creó (o la importó). Null en issues antiguas sin ese dato. */
  createdBy?: Id | null;
}

/** A user-defined tab ("botón personalizado") with free-form content and images. */
export interface CustomSection {
  id: Id;
  label: string;
  color: string;
  content: string;
  imageIds: Id[];
}

export interface Comment {
  id: Id;
  /** Null for comments on the project itself. */
  issueId: Id | null;
  authorId: Id;
  /** Name at the time of writing, so imported or orphaned comments stay readable. */
  authorName: string;
  body: string;
  mentions: Id[];
  /** Emoji → ids of the users who reacted with it. */
  reactions: Record<string, Id[]>;
  createdAt: number;
}

export interface Project {
  id: Id;
  name: string;
  stateId: Id;
  description: string;
  /** Images attached to the project description. */
  imageIds: Id[];
  assigneeId: Id | null;
  priority: Priority;
  labelIds: Id[];
  /** Fecha de inicio y fecha de fin previstas (AAAA-MM-DD). Opcionales; inicio ≤ fin. */
  startDate?: string | null;
  targetDate?: string | null;
  /**
   * Miembros del proyecto (sin el lead, que es `assigneeId`). Solo el lead, los miembros, quien lo
   * creó y los administradores ven el proyecto (`shared/projectAccess.ts`).
   */
  memberIds?: Id[];
  activities: Activity[];
  issues: Issue[];
  sections: CustomSection[];
  comments: Comment[];
  /** Quién lo creó (o lo importó): solo esa persona o un administrador puede eliminarlo. */
  createdBy?: Id | null;
  createdAt: number;
  updatedAt: number;
}

/** One immutable record of something that happened. Workspace-level changes have no project. */
export interface HistoryEntry {
  id: Id;
  at: number;
  projectId: Id | null;
  /** Project name at the time of the change, so entries stay readable after renames or deletion. */
  projectName: string | null;
  actorId: Id | null;
  actorName: string | null;
  action: string;
  detail: string;
}

export interface TemplateIssue {
  title: string;
  description: string;
  priority: Priority;
}

export interface TemplateSection {
  label: string;
  color: string;
  content: string;
}

/**
 * Starting point for a new issue or project. Issue templates use title, description, priority and
 * labels; project templates also create the listed activities, issues and custom sections.
 */
export interface Template {
  id: Id;
  kind: 'issue' | 'project';
  name: string;
  summary: string;
  title: string;
  description: string;
  priority: Priority;
  labelIds: Id[];
  activities: string[];
  issues: TemplateIssue[];
  sections: TemplateSection[];
}

/** Everything that belongs to one group. Groups never see each other's workspace. */
export interface Workspace {
  version: 2;
  states: ProjectState[];
  labels: Label[];
  templates: Template[];
  /** Array order is the card order inside each state column. */
  projects: Project[];
  history: HistoryEntry[];
  /** Último número de issue asignado (no baja al borrar, así un número nunca se reutiliza). */
  issueCounter?: number;
}

export interface User {
  id: Id;
  username: string;
  name: string;
  isAdmin: boolean;
  active: boolean;
  /** Alta en Munay (ms). */
  createdAt?: number;
  /** Última vez que usó la aplicación (ms), o null si nunca entró. */
  lastSeenAt?: number | null;
  /** Tiene Munay abierto ahora mismo. */
  online?: boolean;
  /** Idioma de la interfaz que eligió, o null si aún no eligió (se usa el del navegador). */
  language?: Language | null;
}

interface Group {
  id: Id;
  /** Clave corta y única (GEN): aparece en las URLs y en los identificadores de issue. */
  key: string;
  name: string;
  color: string;
  memberIds: Id[];
}

export interface GroupData extends Group {
  workspace: Workspace;
}

export type NotificationKind = 'asignacion' | 'mencion' | 'comentario' | 'cambio' | 'acceso';

export interface Notification {
  id: Id;
  groupId: Id;
  projectId: Id | null;
  kind: NotificationKind;
  /** Qué pasó, para redactarlo en el idioma de quien lo lee (avisos desde la V009). */
  message: NotificationMessage | null;
  /** Texto ya redactado (en español) de los avisos anteriores; null en los nuevos. */
  text: string | null;
  actorName: string | null;
  createdAt: number;
  readAt: number | null;
}

export interface ViewFilters {
  /** Null shows every visible group. */
  groupId: Id | null;
  /** Any of: 'yo' (me), 'sin' (unassigned) or user ids. Empty = anyone. */
  assignees: string[];
  /** Any of these priorities. Empty = every priority. */
  priorities: Priority[];
  /** Any of these label names, matched across groups. Empty = any label or none. */
  labels: string[];
  text: string;
}

export interface SavedView {
  id: Id;
  name: string;
  layout: 'tablero' | 'lista';
  filters: ViewFilters;
}

export interface Bootstrap {
  me: User;
  /** Only people who share a group with the viewer, plus admins. */
  users: User[];
  groups: GroupData[];
  notifications: Notification[];
  views: SavedView[];
  /** Repositorios de automatización QA de los grupos que ve (shared/qa.ts). */
  qaRepos: QaRepo[];
}

export interface AuditEntry {
  id: Id;
  at: number;
  actorName: string | null;
  action: string;
  detail: string;
}

export interface AdminUser extends User {
  groupIds: Id[];
  createdAt: number;
}

export interface AdminOverview {
  users: AdminUser[];
  groups: (Group & { projectCount: number })[];
  audit: AuditEntry[];
}
