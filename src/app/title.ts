import { useEffect } from 'react';
import type { Bootstrap } from '../../shared/types';
import type { Route } from '../lib/router';

const APP = 'Munay';
const MAX = 60;

const clip = (s: string) => (s.length > MAX ? `${s.slice(0, MAX - 1).trimEnd()}…` : s);

/** Datos mínimos que necesita el título (así se puede probar sin montar la app). */
type TitleData = Pick<Bootstrap, 'groups' | 'views' | 'notifications'>;

/**
 * Título de la pestaña según dónde estás, de lo más concreto a lo más general:
 *
 *   Inbox (4) · Munay
 *   FIN-13 Corregir login · Portal web · Munay
 *   (4) Portal web · General · Munay      ← el contador avisa de no leídas desde cualquier página
 */
export function pageTitle(route: Route, data: TitleData): string {
  const unread = data.notifications.filter((n) => !n.readAt).length;
  const group = 'groupId' in route ? data.groups.find((g) => g.id === route.groupId) : undefined;
  const project = 'projectId' in route ? group?.workspace.projects.find((p) => p.id === route.projectId) : undefined;

  let parts: string[];
  switch (route.page) {
    case 'inbox':
      parts = [unread ? `Inbox (${unread})` : 'Inbox'];
      break;
    case 'mis-tareas':
      parts = ['Mis tareas'];
      break;
    case 'admin':
      parts = ['Administración'];
      break;
    case 'proyectos':
      parts = ['Proyectos'];
      break;
    case 'vistas':
      parts = ['Vistas'];
      break;
    case 'miembros':
      parts = ['Miembros'];
      break;
    case 'grupo-tareas':
      parts = ['Tareas', group ? clip(group.name) : 'Grupo'];
      break;
    case 'sin-acceso':
      parts = ['Sin acceso'];
      break;
    case 'vista': {
      const view = data.views.find((v) => v.id === route.viewId);
      parts = [view ? clip(view.name) : 'Vista', 'Vistas'];
      break;
    }
    case 'grupo':
      parts = [group ? clip(group.name) : 'Grupo'];
      break;
    case 'proyecto':
      parts = [project ? clip(project.name) : 'Proyecto', group?.name ?? ''];
      break;
    case 'issue': {
      const issue = project?.issues.find((i) => i.id === route.issueId);
      const label = issue ? clip([issue.number && group ? `${group.key}-${issue.number}` : null, issue.title].filter(Boolean).join(' ')) : 'Tarea';
      parts = [label, project?.name ?? ''];
      break;
    }
  }

  const title = [...parts.filter(Boolean), APP].join(' · ');
  return unread && route.page !== 'inbox' ? `(${unread}) ${title}` : title;
}

/** Pone `title` en la pestaña mientras el componente esté montado. */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}

/** Títulos de las pantallas sin sesión. */
export const AUTH_TITLES = {
  login: `Iniciar sesión · ${APP}`,
  setup: `Configuración inicial · ${APP}`,
  loading: APP,
} as const;
