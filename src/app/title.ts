import i18next from 'i18next';
import { useEffect } from 'react';
import type { Language } from '../../shared/languages';
import type { Bootstrap } from '../../shared/types';
import type { Route } from '../lib/router';

const MAX = 60;

const clip = (s: string) => (s.length > MAX ? `${s.slice(0, MAX - 1).trimEnd()}…` : s);

/** Datos mínimos que necesita el título (así se puede probar sin montar la app). */
type TitleData = Pick<Bootstrap, 'groups' | 'views' | 'notifications' | 'qaRepos'>;

const appName = (language: Language) => i18next.getFixedT(language, 'common')(($) => $.appName);

/**
 * Título de la pestaña según dónde estás, de lo más concreto a lo más general:
 *
 *   Inbox (4) · Munay
 *   FIN-13 Corregir login · Portal web · Munay
 *   (4) Portal web · General · Munay      ← el contador avisa de no leídas desde cualquier página
 */
export function pageTitle(route: Route, data: TitleData, language: Language): string {
  const t = i18next.getFixedT(language, 'app');
  const unread = data.notifications.filter((n) => !n.readAt).length;
  const group = 'groupId' in route ? data.groups.find((g) => g.id === route.groupId) : undefined;
  const project = 'projectId' in route ? group?.workspace.projects.find((p) => p.id === route.projectId) : undefined;

  let parts: string[];
  switch (route.page) {
    case 'inbox':
      parts = [unread ? t(($) => $.title.inboxUnread, { unread }) : t(($) => $.nav.inbox)];
      break;
    case 'mis-tareas':
      parts = [t(($) => $.nav.myTasks)];
      break;
    case 'admin':
      parts = [t(($) => $.nav.admin)];
      break;
    case 'proyectos':
      parts = [t(($) => $.nav.projects)];
      break;
    case 'agente':
      parts = [t(($) => $.nav.agent)];
      break;
    case 'automatizacion-qa':
      parts = [t(($) => $.nav.qa)];
      break;
    case 'qa-repo': {
      const repo = data.qaRepos.find((r) => r.id === route.repoId);
      parts = [repo ? clip(repo.name) : t(($) => $.title.qaRepo), t(($) => $.nav.qa)];
      break;
    }
    case 'vistas':
      parts = [t(($) => $.nav.views)];
      break;
    case 'miembros':
      parts = [t(($) => $.nav.members)];
      break;
    case 'grupo-tareas':
      parts = [t(($) => $.nav.tasks), group ? clip(group.name) : t(($) => $.title.group)];
      break;
    case 'sin-acceso':
      parts = [t(($) => $.title.noAccess)];
      break;
    case 'vista': {
      const view = data.views.find((v) => v.id === route.viewId);
      parts = [view ? clip(view.name) : t(($) => $.title.view), t(($) => $.nav.views)];
      break;
    }
    case 'grupo':
      parts = [group ? clip(group.name) : t(($) => $.title.group)];
      break;
    case 'proyecto':
      parts = [project ? clip(project.name) : t(($) => $.title.project), group?.name ?? ''];
      break;
    case 'issue': {
      const issue = project?.issues.find((i) => i.id === route.issueId);
      const label = issue
        ? clip([issue.number && group ? `${group.key}-${issue.number}` : null, issue.title].filter(Boolean).join(' '))
        : t(($) => $.title.issue);
      parts = [label, project?.name ?? ''];
      break;
    }
  }

  const title = [...parts.filter(Boolean), appName(language)].join(' · ');
  return unread && route.page !== 'inbox' ? `(${unread}) ${title}` : title;
}

/** Título de las pantallas sin sesión. */
export function authTitle(state: 'login' | 'setup' | 'loading', language: Language): string {
  const t = i18next.getFixedT(language, 'app');
  const app = appName(language);
  if (state === 'login') return `${t(($) => $.title.login)} · ${app}`;
  if (state === 'setup') return `${t(($) => $.title.setup)} · ${app}`;
  return app;
}

/** Pone `title` en la pestaña mientras el componente esté montado. */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
