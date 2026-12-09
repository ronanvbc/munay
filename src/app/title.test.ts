import { describe, expect, it } from 'vitest';
import '../lib/i18n';
import { authTitle, pageTitle } from './title';

type Data = Parameters<typeof pageTitle>[1];

const es = 'es';
const en = 'en';

const data = (unread = 0): Data =>
  ({
    groups: [
      {
        id: 'g1',
        key: 'GEN',
        name: 'General',
        workspace: {
          projects: [
            {
              id: 'p1',
              name: 'Portal web',
              issues: [
                { id: 'i1', title: 'Corregir login', externalId: 'ABC-13', number: 13 },
                { id: 'i2', title: 'Sin código', externalId: null },
              ],
            },
          ],
        },
      },
    ],
    views: [{ id: 'v1', name: 'Urgentes' }],
    qaRepos: [{ id: 'r1', name: 'Pruebas de la API' }],
    notifications: [...Array(unread)].map((_, i) => ({ id: `n${i}`, readAt: null })).concat([{ id: 'leida', readAt: 1 } as never]),
  }) as unknown as Data;

describe('título de la pestaña', () => {
  it('Inbox muestra las no leídas entre paréntesis', () => {
    expect(pageTitle({ page: 'inbox' }, data(4), es)).toBe('Inbox (4) · Munay');
    expect(pageTitle({ page: 'inbox' }, data(0), es)).toBe('Inbox · Munay');
  });

  it('en otras páginas el contador va delante para verse aunque la pestaña sea estrecha', () => {
    expect(pageTitle({ page: 'mis-tareas' }, data(2), es)).toBe('(2) Mis tareas · Munay');
    expect(pageTitle({ page: 'admin' }, data(0), es)).toBe('Administración · Munay');
  });

  it('proyecto, tarea y vista indican dónde estás', () => {
    expect(pageTitle({ page: 'grupo', groupId: 'g1' }, data(), es)).toBe('General · Munay');
    expect(pageTitle({ page: 'proyecto', groupId: 'g1', projectId: 'p1' }, data(), es)).toBe('Portal web · General · Munay');
    expect(pageTitle({ page: 'issue', groupId: 'g1', projectId: 'p1', issueId: 'i1' }, data(), es)).toBe('GEN-13 Corregir login · Portal web · Munay');
    expect(pageTitle({ page: 'issue', groupId: 'g1', projectId: 'p1', issueId: 'i2' }, data(), es)).toBe('Sin código · Portal web · Munay');
    expect(pageTitle({ page: 'vista', viewId: 'v1' }, data(), es)).toBe('Urgentes · Vistas · Munay');
  });

  it('si algo no existe (borrado o sin permiso) no rompe ni revela nada', () => {
    expect(pageTitle({ page: 'proyecto', groupId: 'x', projectId: 'y' }, data(), es)).toBe('Proyecto · Munay');
    expect(pageTitle({ page: 'issue', groupId: 'g1', projectId: 'p1', issueId: 'z' }, data(), es)).toBe('Tarea · Portal web · Munay');
  });

  it('páginas del espacio de trabajo y tareas de un grupo', () => {
    expect(pageTitle({ page: 'proyectos' }, data(), es)).toBe('Proyectos · Munay');
    expect(pageTitle({ page: 'vistas' }, data(), es)).toBe('Vistas · Munay');
    expect(pageTitle({ page: 'agente' }, data(), es)).toBe('Agente · Munay');
    expect(pageTitle({ page: 'agente' }, data(), en)).toBe('Agent · Munay');
    expect(pageTitle({ page: 'automatizacion-qa' }, data(), es)).toBe('Automatización QA · Munay');
    expect(pageTitle({ page: 'automatizacion-qa' }, data(), en)).toBe('QA automation · Munay');
    expect(pageTitle({ page: 'qa-repo', repoId: 'r1' }, data(), es)).toBe('Pruebas de la API · Automatización QA · Munay');
    expect(pageTitle({ page: 'qa-repo', repoId: 'borrado' }, data(), es)).toBe('Repositorio · Automatización QA · Munay');
    expect(pageTitle({ page: 'miembros' }, data(1), es)).toBe('(1) Miembros · Munay');
    expect(pageTitle({ page: 'grupo-tareas', groupId: 'g1' }, data(), es)).toBe('Tareas · General · Munay');
  });

  it('acorta nombres muy largos', () => {
    const d = data();
    (d.views[0] as { name: string }).name = 'x'.repeat(100);
    const title = pageTitle({ page: 'vista', viewId: 'v1' }, d, es);
    expect(title.startsWith(`${'x'.repeat(59)}…`)).toBe(true);
  });

  it('en inglés traduce lo que es de la interfaz y deja tal cual los nombres que pusieron las personas', () => {
    expect(pageTitle({ page: 'inbox' }, data(4), en)).toBe('Inbox (4) · Munay');
    expect(pageTitle({ page: 'mis-tareas' }, data(2), en)).toBe('(2) My tasks · Munay');
    expect(pageTitle({ page: 'grupo-tareas', groupId: 'g1' }, data(), en)).toBe('Tasks · General · Munay');
    expect(pageTitle({ page: 'issue', groupId: 'g1', projectId: 'p1', issueId: 'z' }, data(), en)).toBe('Task · Portal web · Munay');
  });

  it('pantallas sin sesión', () => {
    expect(authTitle('login', es)).toBe('Iniciar sesión · Munay');
    expect(authTitle('setup', en)).toBe('Initial setup · Munay');
    expect(authTitle('loading', en)).toBe('Munay');
  });
});
