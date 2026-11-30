import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { apply, createWorkspace, type Ctx } from '../../shared/logic';
import { workspacePayload } from './workspaceRows';

const ctx: Ctx = { now: 1, id: randomUUID, actor: { id: 'ana', name: 'Ana', isAdmin: false }, userName: (id) => id };

describe('guardado incremental', () => {
  it('solo envía los proyectos que cambiaron y las entradas nuevas del historial', () => {
    let ws = createWorkspace({ id: randomUUID });
    ws = apply(ws, { type: 'project/create', id: 'p1', name: 'Uno', stateId: ws.states[0].id }, ctx);
    ws = apply(ws, { type: 'project/create', id: 'p2', name: 'Dos', stateId: ws.states[0].id }, ctx);
    const after = apply(ws, { type: 'project/rename', projectId: 'p2', name: 'Dos bis' }, ctx);

    const payload = workspacePayload(ws, after);
    expect(payload.projectIds).toEqual(['p1', 'p2']);
    expect(payload.projects.map((p) => p.id)).toEqual(['p2']);
    expect(payload.history.map((h) => h.action)).toEqual(['Proyecto renombrado']);
    expect(payload.history[0].position).toBe(after.history.length - 1);
  });

  it('sin copia previa envía todo', () => {
    let ws = createWorkspace({ id: randomUUID });
    ws = apply(ws, { type: 'project/create', id: 'p1', name: 'Uno', stateId: ws.states[0].id }, ctx);
    const payload = workspacePayload(undefined, ws);
    expect(payload.projects.map((p) => p.id)).toEqual(['p1']);
    expect(payload.history).toHaveLength(ws.history.length);
  });

  it('el creador queda registrado en el proyecto y en sus issues', () => {
    let ws = createWorkspace({ id: randomUUID });
    ws = apply(ws, { type: 'project/create', id: 'p1', name: 'Uno', stateId: ws.states[0].id }, ctx);
    ws = apply(ws, { type: 'issue/add', projectId: 'p1', id: 'i1', title: 'Issue', priority: 'media' }, ctx);
    expect(ws.projects[0].createdBy).toBe('ana');
    expect(ws.projects[0].issues[0].createdBy).toBe('ana');
  });
});
