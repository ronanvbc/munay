import i18next from 'i18next';
import type { Notification } from '../../../shared/types';

/**
 * Frase de un aviso en el idioma actual. Los avisos nuevos traen qué pasó y con qué datos
 * (`message`); los anteriores a la V009 solo traen su texto en español, que se muestra tal cual.
 */
export function notificationText(n: Pick<Notification, 'message' | 'text'>): string {
  const m = n.message;
  if (!m) return n.text ?? '';
  const t = i18next.getFixedT(null, 'inbox');
  switch (m.code) {
    case 'projectAssigned':
      return t(($) => $.messages.projectAssigned, { who: m.who, project: m.project });
    case 'projectMoved':
      return t(($) => $.messages.projectMoved, { who: m.who, project: m.project, state: m.state });
    case 'activityAssigned':
      return t(($) => $.messages.activityAssigned, { who: m.who, activity: m.activity, project: m.project });
    case 'issueAssigned':
      return t(($) => $.messages.issueAssigned, { who: m.who, issue: m.issue, project: m.project });
    case 'issueStatusChanged': {
      const tc = i18next.getFixedT(null, 'common');
      const status = tc(($) => $.issueStatus[m.status]);
      return t(($) => $.messages.issueStatusChanged, { who: m.who, issue: m.issue, status });
    }
    case 'mentionedInProject':
      return t(($) => $.messages.mentionedInProject, { who: m.who, project: m.project });
    case 'mentionedInIssue':
      return t(($) => $.messages.mentionedInIssue, { who: m.who, issue: m.issue });
    case 'commentedOnProject':
      return t(($) => $.messages.commentedOnProject, { who: m.who, project: m.project });
    case 'commentedOnIssue':
      return t(($) => $.messages.commentedOnIssue, { who: m.who, issue: m.issue });
    case 'accessGroup':
      return t(($) => $.messages.accessGroup, { who: m.who, username: m.username, group: m.group });
    case 'accessIssue':
      return t(($) => $.messages.accessIssue, { who: m.who, username: m.username, key: m.key, issue: m.issue, group: m.group });
    case 'accessProject':
      return t(($) => $.messages.accessProject, { who: m.who, username: m.username, project: m.project, group: m.group });
    case 'accessProjectIssue':
      return t(($) => $.messages.accessProjectIssue, { who: m.who, username: m.username, project: m.project, group: m.group });
  }
}

/** Lo que escribió quien pide acceso, si escribió algo («Me asignaron una tarea»). */
export function notificationNote(n: Pick<Notification, 'message'>): string | null {
  const m = n.message;
  if (!m || !('note' in m) || !m.note) return null;
  const t = i18next.getFixedT(null, 'inbox');
  return t(($) => $.messages.accessNote, { note: m.note });
}
