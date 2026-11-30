import { describe, expect, it } from 'vitest';
import { canSeeProject, cleanMembers, visibleWorkspace } from './projectAccess';
import { createWorkspace } from './logic';
import type { HistoryEntry, Project } from './types';

const proyecto = (id: string, extra: Partial<Project>): Project => ({
  id,
  name: id,
  stateId: 's',
  description: '',
  imageIds: [],
  assigneeId: null,
  priority: 'ninguna',
  labelIds: [],
  activities: [],
  issues: [],
  sections: [],
  comments: [],
  createdAt: 0,
  updatedAt: 0,
  ...extra,
});
const entrada = (projectId: string | null): HistoryEntry => ({
  id: `h-${projectId}`,
  at: 0,
  projectId,
  projectName: projectId,
  actorId: null,
  actorName: null,
  action: 'x',
  detail: '',
});

describe('quién ve un proyecto', () => {
  const p = proyecto('p', { assigneeId: 'lead', createdBy: 'autor', memberIds: ['m1'] });

  it('el lead, los miembros, quien lo creó y los administradores; nadie más', () => {
    for (const id of ['lead', 'autor', 'm1']) expect(canSeeProject(p, { id, isAdmin: false })).toBe(true);
    expect(canSeeProject(p, { id: 'otro', isAdmin: false })).toBe(false);
    expect(canSeeProject(p, { id: 'jefa', isAdmin: true })).toBe(true);
  });

  it('el lead no se repite como miembro', () => {
    expect(cleanMembers(['a', 'lead', 'a', 'b'], 'lead')).toEqual(['a', 'b']);
  });

  it('quita los proyectos ajenos y su historial (también el de proyectos eliminados)', () => {
    const ws = {
      ...createWorkspace({ id: () => 'x' }),
      projects: [p, proyecto('mio', { createdBy: 'yo' })],
      history: [entrada(null), entrada('p'), entrada('mio'), entrada('eliminado')],
    };
    const visto = visibleWorkspace(ws, { id: 'yo', isAdmin: false });
    expect(visto.projects.map((x) => x.id)).toEqual(['mio']);
    expect(visto.history.map((h) => h.projectId)).toEqual([null, 'mio']);
    expect(visibleWorkspace(ws, { id: 'jefa', isAdmin: true })).toBe(ws);
  });
});
