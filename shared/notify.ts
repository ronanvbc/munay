import { ISSUE_STATUSES, type Action, type Actor } from './logic';
import type { Id, IssueStatus, NotificationKind, Workspace } from './types';

/**
 * Qué dice un aviso, sin redactar: un código y sus datos. La web lo convierte en frase en el idioma
 * de quien lo lee (src/locales/<idioma>/inbox.json → messages.<code>). Los nombres (proyecto, issue,
 * estado) se guardan tal como eran al ocurrir, igual que antes se guardaban dentro del texto.
 */
export type NotificationMessage =
  | { code: 'projectAssigned'; who: string; project: string }
  | { code: 'projectMoved'; who: string; project: string; state: string }
  | { code: 'activityAssigned'; who: string; activity: string; project: string }
  | { code: 'issueAssigned'; who: string; issue: string; project: string }
  | { code: 'issueStatusChanged'; who: string; issue: string; status: IssueStatus }
  | { code: 'mentionedInProject'; who: string; project: string }
  | { code: 'mentionedInIssue'; who: string; issue: string }
  | { code: 'commentedOnProject'; who: string; project: string }
  | { code: 'commentedOnIssue'; who: string; issue: string }
  | { code: 'accessGroup'; who: string; username: string; group: string; note: string | null }
  | { code: 'accessIssue'; who: string; username: string; key: string; issue: string; group: string; note: string | null }
  | { code: 'accessProject'; who: string; username: string; project: string; group: string; note: string | null }
  | { code: 'accessProjectIssue'; who: string; username: string; project: string; group: string; note: string | null };

export type NotificationCode = NotificationMessage['code'];

/** Datos que lleva cada código (además de `code`). La lectura comprueba exactamente estos. */
const FIELDS: { [C in NotificationCode]: readonly Exclude<keyof Extract<NotificationMessage, { code: C }>, 'code'>[] } = {
  projectAssigned: ['who', 'project'],
  projectMoved: ['who', 'project', 'state'],
  activityAssigned: ['who', 'activity', 'project'],
  issueAssigned: ['who', 'issue', 'project'],
  issueStatusChanged: ['who', 'issue', 'status'],
  mentionedInProject: ['who', 'project'],
  mentionedInIssue: ['who', 'issue'],
  commentedOnProject: ['who', 'project'],
  commentedOnIssue: ['who', 'issue'],
  accessGroup: ['who', 'username', 'group', 'note'],
  accessIssue: ['who', 'username', 'key', 'issue', 'group', 'note'],
  accessProject: ['who', 'username', 'project', 'group', 'note'],
  accessProjectIssue: ['who', 'username', 'project', 'group', 'note'],
};

/** Todos los códigos: la prueba de catálogos exige una frase para cada uno en cada idioma. */
export const NOTIFICATION_CODES = Object.keys(FIELDS) as NotificationCode[];

const NULLABLE = new Set(['note']);

/**
 * Lee un mensaje guardado (JSON). Devuelve null si no se entiende (código desconocido, datos que
 * faltan o de otro tipo): la web muestra entonces el texto antiguo del aviso, si lo hay.
 */
export function parseNotificationMessage(json: string | null | undefined): NotificationMessage | null {
  if (!json) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const code = data.code;
  if (typeof code !== 'string' || !Object.hasOwn(FIELDS, code)) return null;
  const out: Record<string, unknown> = { code };
  for (const field of FIELDS[code as NotificationCode] as readonly string[]) {
    const value = data[field];
    if (field === 'status' ? !ISSUE_STATUSES.includes(value as IssueStatus) : !(typeof value === 'string' || (value === null && NULLABLE.has(field))))
      return null;
    out[field] = value;
  }
  return out as NotificationMessage;
}

export interface NotificationDraft {
  userId: Id;
  projectId: Id | null;
  kind: NotificationKind;
  message: NotificationMessage;
}

/**
 * Notifications produced by one applied action: new assignments, mentions, comments on
 * someone's work and changes to work assigned to someone. Never notifies the actor, and only
 * people in `audience` (the group's members and admins) can receive anything.
 */
export function notificationsFor(before: Workspace, after: Workspace, a: Action, actor: Actor, audience: Set<Id>): NotificationDraft[] {
  if (before === after || !('projectId' in a)) return [];
  const project = after.projects.find((p) => p.id === a.projectId);
  const old = before.projects.find((p) => p.id === a.projectId);
  if (!project || !old) return [];

  const out: NotificationDraft[] = [];
  const notify = (userId: Id | null, kind: NotificationKind, message: NotificationMessage) => {
    if (!userId || userId === actor.id || !audience.has(userId) || out.some((n) => n.userId === userId)) return;
    out.push({ userId, projectId: project.id, kind, message });
  };
  const who = actor.name;

  switch (a.type) {
    case 'project/update':
      if (a.patch.assigneeId !== undefined && project.assigneeId !== old.assigneeId)
        notify(project.assigneeId, 'asignacion', { code: 'projectAssigned', who, project: project.name });
      break;
    case 'project/move': {
      const state = after.states.find((s) => s.id === project.stateId)?.name ?? '';
      if (project.stateId !== old.stateId) notify(project.assigneeId, 'cambio', { code: 'projectMoved', who, project: project.name, state });
      break;
    }
    case 'activity/update': {
      const act = project.activities.find((x) => x.id === a.activityId);
      const prev = old.activities.find((x) => x.id === a.activityId);
      if (act && prev && act.assigneeId !== prev.assigneeId)
        notify(act.assigneeId, 'asignacion', { code: 'activityAssigned', who, activity: act.title, project: project.name });
      break;
    }
    case 'issue/update': {
      const issue = project.issues.find((x) => x.id === a.issueId);
      const prev = old.issues.find((x) => x.id === a.issueId);
      if (!issue || !prev) break;
      if (issue.assigneeId !== prev.assigneeId)
        notify(issue.assigneeId, 'asignacion', { code: 'issueAssigned', who, issue: issue.title, project: project.name });
      else if (issue.status !== prev.status) notify(issue.assigneeId, 'cambio', { code: 'issueStatusChanged', who, issue: issue.title, status: issue.status });
      break;
    }
    case 'comment/add': {
      const comment = project.comments.find((c) => c.id === a.id);
      if (!comment) break;
      const issue = comment.issueId ? project.issues.find((i) => i.id === comment.issueId) : null;
      for (const userId of comment.mentions)
        notify(userId, 'mencion', issue ? { code: 'mentionedInIssue', who, issue: issue.title } : { code: 'mentionedInProject', who, project: project.name });
      notify(
        issue ? issue.assigneeId : project.assigneeId,
        'comentario',
        issue ? { code: 'commentedOnIssue', who, issue: issue.title } : { code: 'commentedOnProject', who, project: project.name },
      );
      break;
    }
  }
  return out;
}
