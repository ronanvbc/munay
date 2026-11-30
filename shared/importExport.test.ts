import { describe, expect, it } from 'vitest';
import { apply, createWorkspace, type Ctx } from './logic';
import { buildExport, ImportError, planImport } from './importExport';
import type { Workspace } from './types';

function counter(prefix: string) {
  let n = 0;
  return () => `${prefix}${++n}`;
}

const ctxFor = (prefix: string): Ctx => ({
  now: 500,
  id: counter(prefix),
  actor: { id: 'ana', name: 'Ana', isAdmin: false },
  userName: (id) => id,
});

function sourceWorkspace(): Workspace {
  const ctx = ctxFor('src');
  let ws = createWorkspace(ctx);
  ws = apply(ws, { type: 'state/add', id: 'qa', name: 'QA', color: '#ec4899' }, ctx);
  ws = apply(ws, { type: 'label/add', id: 'lx', name: 'Legal', color: '#14b8a6' }, ctx);
  ws = apply(ws, { type: 'project/create', id: 'p1', name: 'App', stateId: 'qa' }, ctx);
  ws = apply(ws, { type: 'project/update', projectId: 'p1', patch: { assigneeId: 'ana', labelIds: ['lx'] } }, ctx);
  ws = apply(ws, { type: 'activity/add', projectId: 'p1', id: 'a1', title: 'Pruebas' }, ctx);
  ws = apply(ws, { type: 'images/add', projectId: 'p1', target: { kind: 'activity', id: 'a1' }, imageIds: ['img1'] }, ctx);
  ws = apply(ws, { type: 'comment/add', projectId: 'p1', id: 'c1', issueId: null, body: 'Listo', mentions: [] }, ctx);
  ws = apply(ws, { type: 'project/create', id: 'p2', name: 'Otro', stateId: ws.states[0].id }, ctx);
  return ws;
}

describe('export / import', () => {
  it('round-trips a project with fresh ids, mapped states and labels, images, comments and history', () => {
    const file = buildExport(sourceWorkspace(), ['p1'], { img1: { name: 'a.png', type: 'image/png', dataUrl: 'data:image/png;base64,AAAA' } }, new Date(0));
    expect(file.states.map((s) => s.name)).toEqual(['QA']);
    expect(file.labels.map((l) => l.name)).toEqual(['Legal']);

    const target = createWorkspace({ id: counter('dst') });
    const plan = planImport(JSON.parse(JSON.stringify(file)), target, counter('new'), 9000, new Set(['beto']));

    expect(plan.newStates.map((s) => s.name)).toEqual(['QA']);
    expect(plan.newLabels.map((l) => l.name)).toEqual(['Legal']);
    const [project] = plan.projects;
    expect(project.id).not.toBe('p1');
    expect(project.stateId).toBe(plan.newStates[0].id);
    expect(project.labelIds).toEqual([plan.newLabels[0].id]);
    // Ana is not part of the receiving group, so the assignment and comment author are dropped.
    expect(project.assigneeId).toBeNull();
    expect(project.comments[0]).toMatchObject({ authorId: '', authorName: 'Ana', body: 'Listo' });
    expect(project.activities[0].imageIds).toEqual([plan.images[0].id]);
    expect(plan.history.every((h) => h.projectId === project.id)).toBe(true);

    const merged = apply(
      target,
      {
        type: 'workspace/merge',
        states: plan.newStates,
        labels: plan.newLabels,
        templates: plan.newTemplates,
        projects: plan.projects,
        history: plan.history,
        source: 'x.json',
      },
      ctxFor('log'),
    );
    expect(merged.projects).toHaveLength(1);
    expect(merged.history.at(-1)).toMatchObject({ action: 'Proyecto importado', detail: 'Desde x.json' });
  });

  it('reuses an existing state with the same name and accepts version 1 files', () => {
    const target = createWorkspace({ id: counter('dst') });
    const v1 = {
      format: 'munay',
      version: 1,
      states: [{ id: 's', name: 'por hacer', color: '#000000' }],
      projects: [{ id: 'p', name: 'Viejo', stateId: 's', activities: [], issues: [{ title: 'X', priority: 'alta' }] }],
    };
    const plan = planImport(v1, target, counter('new'), 0, new Set());
    expect(plan.newStates).toEqual([]);
    expect(plan.projects[0]).toMatchObject({ stateId: target.states[0].id, priority: 'ninguna', comments: [] });
    expect(plan.projects[0].issues[0]).toMatchObject({ priority: 'alta', labelIds: [], assigneeId: null });
  });

  it('remaps images embedded in text and carries new templates of a whole-group export', () => {
    const ctx = ctxFor('s');
    let ws = createWorkspace(ctx);
    ws = apply(ws, { type: 'project/create', id: 'p', name: 'P', stateId: ws.states[0].id, description: 'Mira ![captura](img:old1) aquí' }, ctx);
    ws = apply(ws, { type: 'template/add', template: { ...ws.templates[0], id: 'tpl', name: 'Mi plantilla', description: '![x](img:old2)' } }, ctx);
    const images = {
      old1: { name: 'a.png', type: 'image/png', dataUrl: 'data:image/png;base64,AAAA' },
      old2: { name: 'b.png', type: 'image/png', dataUrl: 'data:image/png;base64,BBBB' },
    };
    const file = buildExport(ws, null, images, new Date(0));
    expect(Object.keys(file.images).sort()).toEqual(['old1']);

    const target = createWorkspace({ id: counter('dst') });
    const plan = planImport({ ...file, images }, target, counter('new'), 0, new Set());
    const newId = plan.images.find((i) => i.name === 'a.png')!.id;
    expect(plan.projects[0].description).toBe(`Mira ![captura](img:${newId}) aquí`);
    expect(plan.newTemplates.map((t) => t.name)).toEqual(['Mi plantilla']);
    expect(plan.newTemplates[0].description).toMatch(/^!\[x\]\(img:new\d+\)$/);
  });

  it('rejects files that are not Munay exports', () => {
    const target = createWorkspace({ id: counter('dst') });
    expect(() => planImport({ hello: 1 }, target, counter('n'), 0, new Set())).toThrow(ImportError);
    expect(() => planImport({ format: 'munay', version: 2, projects: [] }, target, counter('n'), 0, new Set())).toThrow(
      'El archivo no contiene proyectos válidos.',
    );
  });
});
