import { describe, expect, it } from 'vitest';
import {
  apply,
  coverImageId,
  createWorkspace,
  extractMentions,
  missingCapability,
  normalizeWorkspace,
  numberIssues,
  type Action,
  type Actor,
  type Ctx,
} from './logic';
import { notificationsFor } from './notify';
import { parseClientAction, ValidationError } from './validate';
import type { Workspace } from './types';

const ana: Actor = { id: 'ana', name: 'Ana', isAdmin: false };
const beto: Actor = { id: 'beto', name: 'Beto', isAdmin: false };
const admin: Actor = { id: 'root', name: 'Admin', isAdmin: true };
const names: Record<string, string> = { ana: 'Ana', beto: 'Beto', root: 'Admin' };

function setup() {
  let n = 0;
  let actor: Actor = ana;
  const ctx = (): Ctx => ({ now: 1000, id: () => `h${++n}`, actor, userName: (id) => names[id] ?? id });
  let ws = createWorkspace(ctx());
  const [todo, doing, review, done] = ws.states.map((s) => s.id);
  const run = (a: Action) => {
    ws = apply(ws, a, ctx());
    return ws;
  };
  const as = (next: Actor) => {
    actor = next;
  };
  const last = (w: Workspace) => w.history[w.history.length - 1];
  return {
    run,
    as,
    last,
    get ws() {
      return ws;
    },
    todo,
    doing,
    review,
    done,
  };
}

describe('projects', () => {
  it('logs creation and moving between states with the actor', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p1', name: '  Web  ', stateId: t.todo });
    const ws = t.run({ type: 'project/move', projectId: 'p1', stateId: t.doing, beforeProjectId: null });
    expect(ws.projects[0]).toMatchObject({ name: 'Web', stateId: t.doing, priority: 'ninguna', assigneeId: null });
    expect(ws.history.map((h) => h.action)).toEqual(['Proyecto creado', 'Estado cambiado']);
    expect(t.last(ws)).toMatchObject({ detail: '«Por hacer» → «En progreso»', actorName: 'Ana' });
  });

  it('places a moved project before the drop target and ignores no-op moves', () => {
    const t = setup();
    for (const id of ['a', 'b', 'c']) t.run({ type: 'project/create', id, name: id, stateId: t.todo });
    let ws = t.run({ type: 'project/move', projectId: 'c', stateId: t.todo, beforeProjectId: 'a' });
    expect(ws.projects.map((p) => p.id)).toEqual(['c', 'a', 'b']);
    const before = ws;
    ws = t.run({ type: 'project/move', projectId: 'a', stateId: t.todo, beforeProjectId: 'b' });
    expect(ws).toBe(before);
  });

  it('describes assignee, priority and label changes by name', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p', name: 'P', stateId: t.todo });
    const bug = t.ws.labels.find((l) => l.name === 'Bug')!.id;
    const ws = t.run({ type: 'project/update', projectId: 'p', patch: { assigneeId: 'beto', priority: 'alta', labelIds: [bug, 'nope'] } });
    expect(ws.projects[0].labelIds).toEqual([bug]);
    expect(t.last(ws).detail).toBe('responsable → Beto, prioridad → Alta, etiquetas → Bug');
  });

  it('al ceder el lead, el anterior queda como miembro y el nuevo sale de la lista de miembros', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p', name: 'P', stateId: t.todo, assigneeId: 'ana', memberIds: ['beto', 'ana'] });
    expect(t.ws.projects[0].memberIds).toEqual(['beto']);
    const ws = t.run({ type: 'project/update', projectId: 'p', patch: { assigneeId: 'beto' } });
    expect(ws.projects[0]).toMatchObject({ assigneeId: 'beto', memberIds: ['ana'] });
  });

  it('guarda las fechas de inicio y fin, opcionales y con el inicio antes del fin', () => {
    const t = setup();
    let ws = t.run({ type: 'project/create', id: 'p', name: 'P', stateId: t.todo, startDate: '2026-12-10', targetDate: '2026-12-01' });
    // Al crear, un fin anterior al inicio se descarta.
    expect(ws.projects[0]).toMatchObject({ startDate: '2026-12-10', targetDate: null });
    ws = t.run({ type: 'project/update', projectId: 'p', patch: { targetDate: '2026-12-20' } });
    expect(ws.projects[0].targetDate).toBe('2026-12-20');
    expect(t.last(ws).detail).toBe('fin → 2026-12-20');
    // Al editar, un cambio que deja el fin antes del inicio no se aplica.
    const before = ws;
    expect(t.run({ type: 'project/update', projectId: 'p', patch: { startDate: '2026-12-31' } })).toBe(before);
    ws = t.run({ type: 'project/update', projectId: 'p', patch: { startDate: null } });
    expect(ws.projects[0]).toMatchObject({ startDate: null, targetDate: '2026-12-20' });
  });
});

describe('project content', () => {
  it('records activity completion and issue status changes', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p', name: 'P', stateId: t.todo });
    t.run({ type: 'activity/add', projectId: 'p', id: 'a1', title: 'Diseño' });
    let ws = t.run({ type: 'activity/update', projectId: 'p', activityId: 'a1', patch: { done: true } });
    expect(t.last(ws)).toMatchObject({ action: 'Actividad completada', detail: '«Diseño»' });
    t.run({ type: 'issue/add', projectId: 'p', id: 'i1', title: 'Error login', priority: 'alta' });
    ws = t.run({ type: 'issue/update', projectId: 'p', issueId: 'i1', patch: { status: 'cerrado' } });
    expect(t.last(ws).detail).toBe('«Error login»: Abierto → Cerrado');
  });

  it('never erases a title with a blank edit', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p', name: 'P', stateId: t.todo });
    t.run({ type: 'activity/add', projectId: 'p', id: 'a1', title: 'Diseño' });
    const before = t.ws;
    expect(t.run({ type: 'activity/update', projectId: 'p', activityId: 'a1', patch: { title: '  ' } })).toBe(before);
  });

  it('adds and removes images on any module', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p', name: 'P', stateId: t.todo });
    t.run({ type: 'section/add', projectId: 'p', id: 's1', label: 'Diseños', color: '#3b82f6' });
    let ws = t.run({ type: 'images/add', projectId: 'p', target: { kind: 'section', id: 's1' }, imageIds: ['img1', 'img2'] });
    expect(ws.projects[0].sections[0].imageIds).toEqual(['img1', 'img2']);
    ws = t.run({ type: 'images/remove', projectId: 'p', target: { kind: 'section', id: 's1' }, imageId: 'img1' });
    expect(ws.projects[0].sections[0].imageIds).toEqual(['img2']);
  });
});

describe('comments', () => {
  it('lets only the author or an admin delete a comment, and toggles reactions', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p', name: 'P', stateId: t.todo });
    t.run({ type: 'comment/add', projectId: 'p', id: 'c1', issueId: null, body: 'Hola @beto', mentions: ['beto'] });
    t.as(beto);
    let ws = t.run({ type: 'comment/react', projectId: 'p', commentId: 'c1', emoji: '👍' });
    expect(ws.projects[0].comments[0].reactions).toEqual({ '👍': ['beto'] });
    ws = t.run({ type: 'comment/react', projectId: 'p', commentId: 'c1', emoji: '👍' });
    expect(ws.projects[0].comments[0].reactions).toEqual({});
    const before = t.ws;
    expect(t.run({ type: 'comment/delete', projectId: 'p', commentId: 'c1' })).toBe(before);
    t.as(admin);
    expect(t.run({ type: 'comment/delete', projectId: 'p', commentId: 'c1' }).projects[0].comments).toHaveLength(0);
  });

  it('extracts mentions only for known people', () => {
    const people = [
      { id: 'ana', username: 'ana' },
      { id: 'beto', username: 'Beto.R' },
    ];
    expect(extractMentions('gracias @beto.r y @nadie, ver @ANA', people)).toEqual(['ana', 'beto']);
  });
});

describe('labels and states', () => {
  it('removes a deleted label from projects and issues', () => {
    const t = setup();
    const bug = t.ws.labels[0].id;
    t.run({ type: 'project/create', id: 'p', name: 'P', stateId: t.todo });
    t.run({ type: 'project/update', projectId: 'p', patch: { labelIds: [bug] } });
    t.run({ type: 'issue/add', projectId: 'p', id: 'i', title: 'I', priority: 'baja' });
    t.run({ type: 'issue/update', projectId: 'p', issueId: 'i', patch: { labelIds: [bug] } });
    const ws = t.run({ type: 'label/delete', labelId: bug });
    expect(ws.projects[0].labelIds).toEqual([]);
    expect(ws.projects[0].issues[0].labelIds).toEqual([]);
  });

  it('moves projects out of a deleted state and logs each move', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p', name: 'P', stateId: t.review });
    const ws = t.run({ type: 'state/delete', stateId: t.review, moveToStateId: t.done });
    expect(ws.projects[0].stateId).toBe(t.done);
    expect(ws.history.slice(-2).map((h) => h.action)).toEqual(['Estado cambiado', 'Estado eliminado']);
  });
});

describe('templates', () => {
  it('ships default issue and project templates linked to existing labels', () => {
    const t = setup();
    const bug = t.ws.labels.find((l) => l.name === 'Bug')!.id;
    const report = t.ws.templates.find((x) => x.name === 'Reporte de bug')!;
    expect(report).toMatchObject({ kind: 'issue', priority: 'alta', labelIds: [bug] });
    expect(t.ws.templates.filter((x) => x.kind === 'project').length).toBeGreaterThanOrEqual(3);
  });

  it('creates a project with every property and the template content in one step', () => {
    const t = setup();
    const qa = t.ws.templates.find((x) => x.name === 'Plan de pruebas (QA)')!;
    const ws = t.run({
      type: 'project/create',
      id: 'p',
      name: 'Calidad v2',
      stateId: t.todo,
      description: 'Alcance',
      priority: 'urgente',
      assigneeId: 'beto',
      templateId: qa.id,
    });
    const p = ws.projects[0];
    expect(p).toMatchObject({ description: 'Alcance', priority: 'urgente', assigneeId: 'beto' });
    expect(p.activities.map((a) => a.title)).toEqual(qa.activities);
    expect(p.sections.map((s) => s.label)).toEqual(['Riesgos']);
    expect(t.last(ws).detail).toBe('En «Por hacer» · plantilla «Plan de pruebas (QA)»');
  });

  it('creates a complete issue and records the template name', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p', name: 'P', stateId: t.todo });
    const ws = t.run({
      type: 'issue/add',
      projectId: 'p',
      id: 'i',
      title: 'Bug: login',
      priority: 'alta',
      description: '## Pasos',
      status: 'en_progreso',
      assigneeId: 'beto',
      labelIds: [t.ws.labels[0].id],
      templateName: 'Reporte de bug',
    });
    expect(ws.projects[0].issues[0]).toMatchObject({ status: 'en_progreso', assigneeId: 'beto', description: '## Pasos' });
    expect(t.last(ws).detail).toContain('plantilla «Reporte de bug»');
  });

  it('adds default templates to workspaces stored before templates existed', () => {
    const t = setup();
    const { templates: _ignored, ...old } = t.ws;
    const fixed = normalizeWorkspace(old as Workspace, () => 'id');
    expect(fixed.templates.length).toBeGreaterThan(0);
  });

  it('finds images embedded in a description for the card cover', () => {
    const t = setup();
    const ws = t.run({ type: 'project/create', id: 'p', name: 'P', stateId: t.todo, description: 'texto\n![a](img:abc-1)' });
    expect(coverImageId(ws.projects[0])).toBe('abc-1');
  });
});

describe('notifications', () => {
  it('notifies new assignees, mentions and assignees of commented work, never the actor', () => {
    const t = setup();
    const audience = new Set(['ana', 'beto']);
    t.run({ type: 'project/create', id: 'p', name: 'Web', stateId: t.todo });
    let before = t.ws;
    let action: Action = { type: 'project/update', projectId: 'p', patch: { assigneeId: 'beto' } };
    expect(notificationsFor(before, t.run(action), action, ana, audience)).toEqual([
      { userId: 'beto', projectId: 'p', kind: 'asignacion', message: { code: 'projectAssigned', who: 'Ana', project: 'Web' } },
    ]);
    before = t.ws;
    action = { type: 'comment/add', projectId: 'p', id: 'c', issueId: null, body: '@beto @ana', mentions: ['beto', 'ana', 'intruso'] };
    const sent = notificationsFor(before, t.run(action), action, ana, audience);
    expect(sent.map((n) => [n.userId, n.kind])).toEqual([['beto', 'mencion']]);
  });
});

describe('validation', () => {
  it('accepts well-formed actions and rejects bad or server-only ones', () => {
    const parsed = parseClientAction({ type: 'project/create', id: 'abc', name: 'X', stateId: 's1', extra: 1 });
    expect(parsed).toMatchObject({ type: 'project/create', id: 'abc', name: 'X', stateId: 's1', templateId: null });
    expect(parsed).not.toHaveProperty('extra');
    expect(() => parseClientAction({ type: 'template/add', template: { id: 't', kind: 'otro', name: 'X' } })).toThrow(ValidationError);
    expect(() => parseClientAction({ type: 'project/describe', projectId: 'p', description: 42 })).toThrow(ValidationError);
    expect(() => parseClientAction({ type: 'workspace/merge', projects: [] })).toThrow(ValidationError);
    expect(() => parseClientAction({ type: 'project/rename', projectId: '../etc', name: 'x' })).toThrow(ValidationError);
  });
});

describe('números de issue', () => {
  const add = (t: ReturnType<typeof setup>, id: string) => t.run({ type: 'issue/add', projectId: 'p1', id, title: id, priority: 'media' } as Action);

  it('son correlativos por grupo y nunca se reutilizan', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p1', name: 'P', stateId: t.todo });
    add(t, 'a');
    add(t, 'b');
    expect(t.ws.projects[0].issues.map((i) => i.number)).toEqual([1, 2]);
    t.run({ type: 'issue/delete', projectId: 'p1', issueId: 'b' } as Action);
    add(t, 'c');
    // El 2 era de una issue borrada: un enlace viejo a GEN-2 no debe abrir otra distinta.
    expect(t.ws.projects[0].issues.map((i) => i.number)).toEqual([1, 3]);
  });

  it('las issues existentes sin número lo reciben en orden de creación, una sola vez', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p1', name: 'P', stateId: t.todo });
    const legacy = {
      ...t.ws,
      issueCounter: undefined,
      projects: [
        {
          ...t.ws.projects[0],
          issues: [
            { id: 'y', createdAt: 20 },
            { id: 'x', createdAt: 10 },
          ] as never,
        },
      ],
    } as Workspace;
    const numbered = normalizeWorkspace(legacy, () => 'id');
    expect(numbered.projects[0].issues.map((i) => [i.id, i.number])).toEqual([
      ['y', 2],
      ['x', 1],
    ]);
    expect(numberIssues(numbered)).toBe(numbered);
  });

  it('lo importado de otro grupo toma números nuevos', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p1', name: 'P', stateId: t.todo });
    add(t, 'a');
    const foreign = { ...t.ws.projects[0], id: 'p2', issues: [{ ...t.ws.projects[0].issues[0], id: 'z', number: 1 }] };
    const ws = t.run({ type: 'workspace/merge', states: [], labels: [], templates: [], projects: [foreign], history: [], source: 'archivo' } as Action);
    expect(ws.projects.flatMap((p) => p.issues.map((i) => i.number))).toEqual([1, 2]);
  });
});

describe('eliminar proyectos: solo quien lo creó o un administrador', () => {
  it('otro miembro no puede; el creador y un administrador sí', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p1', name: 'De Ana', stateId: t.todo });
    t.run({ type: 'project/create', id: 'p2', name: 'Otro de Ana', stateId: t.todo });
    expect(t.ws.projects[0].createdBy).toBe('ana');

    t.as(beto);
    const del1: Action = { type: 'project/delete', projectId: 'p1' };
    expect(missingCapability(t.ws, del1, beto)).toBe('project.delete');
    const before = t.ws;
    expect(t.run(del1)).toBe(before);

    t.as(ana);
    expect(missingCapability(t.ws, del1, ana)).toBeNull();
    expect(t.run(del1).projects.map((p) => p.id)).toEqual(['p2']);

    t.as(admin);
    expect(t.run({ type: 'project/delete', projectId: 'p2' }).projects).toEqual([]);
  });

  it('un proyecto antiguo sin autor toma el del historial; si no hay, solo lo elimina un administrador', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p1', name: 'Viejo', stateId: t.todo });
    const legacy = { ...t.ws, projects: t.ws.projects.map(({ createdBy: _c, ...p }) => p) } as Workspace;
    expect(normalizeWorkspace(legacy, () => 'x').projects[0].createdBy).toBe('ana');
    const orphan = normalizeWorkspace({ ...legacy, history: [] }, () => 'x');
    expect(orphan.projects[0].createdBy).toBeNull();
    expect(missingCapability(orphan, { type: 'project/delete', projectId: 'p1' }, ana)).toBe('project.delete');
    expect(missingCapability(orphan, { type: 'project/delete', projectId: 'p1' }, admin)).toBeNull();
  });

  it('lo importado queda a nombre de quien lo importa, aunque el archivo diga otra cosa', () => {
    const t = setup();
    t.run({ type: 'project/create', id: 'p1', name: 'P', stateId: t.todo });
    const foreign = { ...t.ws.projects[0], id: 'p9', createdBy: 'beto', issues: [] };
    const ws = t.run({ type: 'workspace/merge', states: [], labels: [], templates: [], projects: [foreign], history: [], source: 'archivo' } as Action);
    expect(ws.projects.find((p) => p.id === 'p9')?.createdBy).toBe('ana');
  });
});
