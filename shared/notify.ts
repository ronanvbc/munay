import { ISSUE_STATUS_LABEL, type Action, type Actor } from './logic';
import type { Id, NotificationKind, Workspace } from './types';

export interface NotificationDraft {
  userId: Id;
  projectId: Id | null;
  kind: NotificationKind;
  text: string;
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
  const notify = (userId: Id | null, kind: NotificationKind, text: string) => {
    if (!userId || userId === actor.id || !audience.has(userId) || out.some((n) => n.userId === userId)) return;
    out.push({ userId, projectId: project.id, kind, text });
  };
  const who = actor.name;

  switch (a.type) {
    case 'project/update':
      if (a.patch.assigneeId !== undefined && project.assigneeId !== old.assigneeId)
        notify(project.assigneeId, 'asignacion', `${who} te asignó el proyecto «${project.name}»`);
      break;
    case 'project/move': {
      const state = after.states.find((s) => s.id === project.stateId)?.name ?? '';
      if (project.stateId !== old.stateId) notify(project.assigneeId, 'cambio', `${who} movió «${project.name}» a «${state}»`);
      break;
    }
    case 'activity/update': {
      const act = project.activities.find((x) => x.id === a.activityId);
      const prev = old.activities.find((x) => x.id === a.activityId);
      if (act && prev && act.assigneeId !== prev.assigneeId)
        notify(act.assigneeId, 'asignacion', `${who} te asignó la actividad «${act.title}» en «${project.name}»`);
      break;
    }
    case 'issue/update': {
      const issue = project.issues.find((x) => x.id === a.issueId);
      const prev = old.issues.find((x) => x.id === a.issueId);
      if (!issue || !prev) break;
      if (issue.assigneeId !== prev.assigneeId) notify(issue.assigneeId, 'asignacion', `${who} te asignó el issue «${issue.title}» en «${project.name}»`);
      else if (issue.status !== prev.status)
        notify(issue.assigneeId, 'cambio', `${who} cambió tu issue «${issue.title}» a ${ISSUE_STATUS_LABEL[issue.status]}`);
      break;
    }
    case 'comment/add': {
      const comment = project.comments.find((c) => c.id === a.id);
      if (!comment) break;
      const issue = comment.issueId ? project.issues.find((i) => i.id === comment.issueId) : null;
      const where = issue ? `el issue «${issue.title}»` : `«${project.name}»`;
      for (const userId of comment.mentions) notify(userId, 'mencion', `${who} te mencionó en ${where}`);
      notify(issue ? issue.assigneeId : project.assigneeId, 'comentario', `${who} comentó en ${where}`);
      break;
    }
  }
  return out;
}
