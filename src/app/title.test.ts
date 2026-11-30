import { describe, expect, it } from 'vitest';
import { pageTitle } from './title';

type Data = Parameters<typeof pageTitle>[1];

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
    notifications: [...Array(unread)].map((_, i) => ({ id: `n${i}`, readAt: null })).concat([{ id: 'leida', readAt: 1 } as never]),
  }) as unknown as Data;

describe('título de la pestaña', () => {
  it('Inbox muestra las no leídas entre paréntesis', () => {
    expect(pageTitle({ page: 'inbox' }, data(4))).toBe('Inbox (4) · Munay');
    expect(pageTitle({ page: 'inbox' }, data(0))).toBe('Inbox · Munay');
  });

  it('en otras páginas el contador va delante para verse aunque la pestaña sea estrecha', () => {
    expect(pageTitle({ page: 'mis-tareas' }, data(2))).toBe('(2) Mis tareas · Munay');
    expect(pageTitle({ page: 'admin' }, data(0))).toBe('Administración · Munay');
  });

  it('proyecto, tarea y vista indican dónde estás', () => {
    expect(pageTitle({ page: 'grupo', groupId: 'g1' }, data())).toBe('General · Munay');
    expect(pageTitle({ page: 'proyecto', groupId: 'g1', projectId: 'p1' }, data())).toBe('Portal web · General · Munay');
    expect(pageTitle({ page: 'issue', groupId: 'g1', projectId: 'p1', issueId: 'i1' }, data())).toBe('GEN-13 Corregir login · Portal web · Munay');
    expect(pageTitle({ page: 'issue', groupId: 'g1', projectId: 'p1', issueId: 'i2' }, data())).toBe('Sin código · Portal web · Munay');
    expect(pageTitle({ page: 'vista', viewId: 'v1' }, data())).toBe('Urgentes · Vistas · Munay');
  });

  it('si algo no existe (borrado o sin permiso) no rompe ni revela nada', () => {
    expect(pageTitle({ page: 'proyecto', groupId: 'x', projectId: 'y' }, data())).toBe('Proyecto · Munay');
    expect(pageTitle({ page: 'issue', groupId: 'g1', projectId: 'p1', issueId: 'z' }, data())).toBe('Tarea · Portal web · Munay');
  });

  it('páginas del espacio de trabajo y tareas de un grupo', () => {
    expect(pageTitle({ page: 'proyectos' }, data())).toBe('Proyectos · Munay');
    expect(pageTitle({ page: 'vistas' }, data())).toBe('Vistas · Munay');
    expect(pageTitle({ page: 'miembros' }, data(1))).toBe('(1) Miembros · Munay');
    expect(pageTitle({ page: 'grupo-tareas', groupId: 'g1' }, data())).toBe('Tareas · General · Munay');
  });

  it('acorta nombres muy largos', () => {
    const d = data();
    (d.views[0] as { name: string }).name = 'x'.repeat(100);
    const title = pageTitle({ page: 'vista', viewId: 'v1' }, d);
    expect(title.startsWith(`${'x'.repeat(59)}…`)).toBe(true);
  });
});
