import type {
  Activity,
  Comment,
  CustomSection,
  HistoryEntry,
  Id,
  Issue,
  IssueStatus,
  Label,
  Priority,
  Project,
  ProjectState,
  Template,
  Workspace,
} from './types';
import { can, type Capability } from './permissions';
import { cleanMembers } from './projectAccess';

export type ImageTarget = { kind: 'project' } | { kind: 'activity' | 'issue' | 'section'; id: Id };

type ProjectPatch = Partial<Pick<Project, 'assigneeId' | 'priority' | 'labelIds' | 'startDate' | 'targetDate' | 'memberIds'>>;
export type ActivityPatch = Partial<Pick<Activity, 'title' | 'done' | 'dueDate' | 'notes' | 'assigneeId'>>;
export type IssuePatch = Partial<Pick<Issue, 'title' | 'description' | 'status' | 'priority' | 'assigneeId' | 'labelIds'>>;
type SectionPatch = Partial<Pick<CustomSection, 'label' | 'color' | 'content'>>;
type NamedPatch = Partial<Pick<ProjectState, 'name' | 'color'>>;
type TemplatePatch = Partial<Omit<Template, 'id' | 'kind'>>;

/** Every change to a group's workspace. Creation actions carry the new id so callers can select the result. */
export type Action =
  | {
      type: 'project/create';
      id: Id;
      name: string;
      stateId: Id;
      description?: string;
      priority?: Priority;
      assigneeId?: Id | null;
      labelIds?: Id[];
      startDate?: string | null;
      targetDate?: string | null;
      memberIds?: Id[];
      /** Copies the template's activities, issues and sections into the new project. */
      templateId?: Id | null;
    }
  | { type: 'project/rename'; projectId: Id; name: string }
  | { type: 'project/describe'; projectId: Id; description: string }
  | { type: 'project/update'; projectId: Id; patch: ProjectPatch }
  | { type: 'project/delete'; projectId: Id }
  | { type: 'project/move'; projectId: Id; stateId: Id; beforeProjectId: Id | null }
  | { type: 'images/add'; projectId: Id; target: ImageTarget; imageIds: Id[] }
  | { type: 'images/remove'; projectId: Id; target: ImageTarget; imageId: Id }
  | { type: 'activity/add'; projectId: Id; id: Id; title: string }
  | { type: 'activity/update'; projectId: Id; activityId: Id; patch: ActivityPatch }
  | { type: 'activity/delete'; projectId: Id; activityId: Id }
  | {
      type: 'issue/add';
      projectId: Id;
      id: Id;
      title: string;
      priority: Priority;
      description?: string;
      status?: IssueStatus;
      assigneeId?: Id | null;
      labelIds?: Id[];
      /** Name of the template used, recorded in the history. */
      templateName?: string | null;
    }
  | { type: 'issue/update'; projectId: Id; issueId: Id; patch: IssuePatch }
  | { type: 'issue/delete'; projectId: Id; issueId: Id }
  | { type: 'section/add'; projectId: Id; id: Id; label: string; color: string }
  | { type: 'section/update'; projectId: Id; sectionId: Id; patch: SectionPatch }
  | { type: 'section/delete'; projectId: Id; sectionId: Id }
  | { type: 'comment/add'; projectId: Id; id: Id; issueId: Id | null; body: string; mentions: Id[] }
  | { type: 'comment/delete'; projectId: Id; commentId: Id }
  | { type: 'comment/react'; projectId: Id; commentId: Id; emoji: string }
  | { type: 'state/add'; id: Id; name: string; color: string }
  | { type: 'state/update'; stateId: Id; patch: NamedPatch }
  | { type: 'state/reorder'; stateId: Id; toIndex: number }
  | { type: 'state/delete'; stateId: Id; moveToStateId: Id }
  | { type: 'label/add'; id: Id; name: string; color: string }
  | { type: 'label/update'; labelId: Id; patch: NamedPatch }
  | { type: 'label/delete'; labelId: Id }
  | { type: 'template/add'; template: Template }
  | { type: 'template/update'; templateId: Id; patch: TemplatePatch }
  | { type: 'template/delete'; templateId: Id }
  | {
      type: 'workspace/merge';
      states: ProjectState[];
      labels: Label[];
      templates: Template[];
      projects: Project[];
      history: HistoryEntry[];
      source: string;
    };

export interface Actor {
  id: Id;
  name: string;
  isAdmin: boolean;
}

/** Clock, ids and people lookup, injected so the logic stays pure and testable. */
export interface Ctx {
  now: number;
  id: () => Id;
  actor: Actor | null;
  userName: (id: Id) => string;
}

export const ISSUE_STATUS_LABEL: Record<IssueStatus, string> = {
  abierto: 'Abierto',
  en_progreso: 'En progreso',
  cerrado: 'Cerrado',
};

// Textos en español solo para el historial, que aún se guarda redactado; la interfaz usa
// common.json → priority.<código>.
const PRIORITY_LABEL: Record<Priority, string> = {
  ninguna: 'Sin prioridad',
  baja: 'Baja',
  media: 'Media',
  alta: 'Alta',
  urgente: 'Urgente',
};

export const PRIORITIES = Object.keys(PRIORITY_LABEL) as Priority[];
export const ISSUE_STATUSES = Object.keys(ISSUE_STATUS_LABEL) as IssueStatus[];
export const REACTIONS = ['👍', '🎉', '❤️', '👀', '🚀', '😄'];

export const PALETTE = ['#8b8d98', '#3b82f6', '#8b5cf6', '#ec4899', '#ef4444', '#f59e0b', '#22c55e', '#14b8a6'];

const FIELD_LABEL: Record<string, string> = {
  title: 'título',
  notes: 'notas',
  description: 'descripción',
  label: 'nombre',
  color: 'color',
  content: 'contenido',
  name: 'nombre',
  summary: 'resumen',
  activities: 'actividades',
  issues: 'issues',
  sections: 'secciones',
};

export function createWorkspace(ctx: Pick<Ctx, 'id'>): Workspace {
  const states: [string, string][] = [
    ['Por hacer', PALETTE[0]],
    ['En progreso', PALETTE[1]],
    ['En revisión', PALETTE[5]],
    ['Completado', PALETTE[6]],
  ];
  const labels: [string, string][] = [
    ['Bug', PALETTE[4]],
    ['Mejora', PALETTE[1]],
    ['Funcionalidad', PALETTE[2]],
  ];
  const created = labels.map(([name, color]) => ({ id: ctx.id(), name, color }));
  return {
    version: 2,
    states: states.map(([name, color]) => ({ id: ctx.id(), name, color })),
    labels: created,
    templates: defaultTemplates(created, ctx.id),
    projects: [],
    history: [],
  };
}

/** Built-in templates, linked to the group's labels by name when they exist. */
function defaultTemplates(labels: Label[], id: () => Id): Template[] {
  const label = (name: string) => labels.filter((l) => l.name === name).map((l) => l.id);
  const base = { title: '', description: '', priority: 'ninguna' as Priority, labelIds: [] as Id[], activities: [] as string[], issues: [], sections: [] };
  return [
    {
      ...base,
      id: id(),
      kind: 'issue',
      name: 'Reporte de bug',
      summary: 'Pasos para reproducir, resultado esperado y actual',
      title: 'Bug: ',
      priority: 'alta',
      labelIds: label('Bug'),
      description:
        '## Pasos para reproducir\n1. \n2. \n\n## Resultado esperado\n\n\n## Resultado actual\n\n\n## Entorno\n- Navegador / dispositivo: \n- Versión: ',
    },
    {
      ...base,
      id: id(),
      kind: 'issue',
      name: 'Caso de prueba fallido',
      summary: 'Para QA: caso, precondiciones, pasos y evidencia',
      title: 'Falla en caso de prueba: ',
      priority: 'alta',
      labelIds: label('Bug'),
      description:
        '## Caso de prueba\n- ID: \n- Requisito: \n\n## Precondiciones\n\n\n## Pasos ejecutados\n1. \n\n## Resultado obtenido\n\n\n## Evidencia\nPega aquí las capturas de pantalla.',
    },
    {
      ...base,
      id: id(),
      kind: 'issue',
      name: 'Solicitud de mejora',
      summary: 'Problema, propuesta y criterios de aceptación',
      priority: 'media',
      labelIds: label('Mejora'),
      description: '## Problema\n\n\n## Propuesta\n\n\n## Criterios de aceptación\n- [ ] \n- [ ] ',
    },
    {
      ...base,
      id: id(),
      kind: 'project',
      name: 'Plan de pruebas (QA)',
      summary: 'Ciclo completo de pruebas con criterios de salida',
      priority: 'alta',
      description:
        '## Alcance\n\n\n## Estrategia de pruebas\n- Funcionales\n- Regresión\n- Exploratorias\n\n## Criterios de salida\n- [ ] Sin bugs críticos abiertos\n- [ ] 95 % de los casos ejecutados\n- [ ] Informe de resultados aprobado',
      activities: [
        'Analizar requerimientos',
        'Diseñar casos de prueba',
        'Preparar datos y entornos',
        'Ejecutar pruebas',
        'Pruebas de regresión',
        'Informe de resultados',
      ],
      sections: [{ label: 'Riesgos', color: PALETTE[4], content: '- Riesgo: \n  - Impacto: \n  - Mitigación: ' }],
    },
    {
      ...base,
      id: id(),
      kind: 'project',
      name: 'Lanzamiento de producto',
      summary: 'Objetivos, comunicación, lanzamiento y retrospectiva',
      priority: 'media',
      description: '## Objetivo\n\n\n## Público\n\n\n## Métricas de éxito\n- ',
      activities: ['Definir objetivos y métricas', 'Plan de comunicación', 'Preparar materiales', 'Lanzamiento', 'Retrospectiva'],
      sections: [{ label: 'Materiales', color: PALETTE[3], content: 'Pega aquí piezas gráficas y enlaces.' }],
    },
    {
      ...base,
      id: id(),
      kind: 'project',
      name: 'Sprint de desarrollo',
      summary: 'Planificación, desarrollo, QA, demo y retro',
      description: '## Objetivo del sprint\n\n\n## Alcance\n- ',
      activities: ['Planificación', 'Desarrollo', 'Revisión de código', 'QA', 'Demo', 'Retrospectiva'],
    },
  ];
}

/** Fills fields added after a workspace was first stored, so older data keeps working. */
/**
 * Da número a las issues que no lo tienen (o que lo repiten, p. ej. al importar de otro grupo),
 * en orden de creación. Devuelve el mismo objeto si no hay nada que cambiar.
 */
export function numberIssues(ws: Workspace): Workspace {
  const used = new Set<number>();
  const pending: { p: number; i: number; at: number }[] = [];
  let max = ws.issueCounter ?? 0;
  ws.projects.forEach((p, pi) =>
    p.issues.forEach((issue, ii) => {
      const n = issue.number;
      if (typeof n === 'number' && Number.isInteger(n) && n > 0 && !used.has(n)) {
        used.add(n);
        max = Math.max(max, n);
      } else pending.push({ p: pi, i: ii, at: issue.createdAt });
    }),
  );
  if (!pending.length) return max === ws.issueCounter ? ws : { ...ws, issueCounter: max };
  pending.sort((a, b) => a.at - b.at || a.p - b.p || a.i - b.i);
  const assigned = new Map<string, number>();
  for (const x of pending) assigned.set(`${x.p}:${x.i}`, ++max);
  return {
    ...ws,
    issueCounter: max,
    projects: ws.projects.map((p, pi) =>
      p.issues.some((_, ii) => assigned.has(`${pi}:${ii}`))
        ? { ...p, issues: p.issues.map((issue, ii) => (assigned.has(`${pi}:${ii}`) ? { ...issue, number: assigned.get(`${pi}:${ii}`) } : issue)) }
        : p,
    ),
  };
}

export function normalizeWorkspace(ws: Workspace, id: () => Id): Workspace {
  return numberIssues(normalizeFields(ws, id));
}

/** Quién creó cada proyecto según el historial (para proyectos guardados antes de existir el dato). */
function creatorsFromHistory(history: HistoryEntry[]): Map<Id, Id> {
  const creators = new Map<Id, Id>();
  for (const h of history ?? [])
    if (h.projectId && h.actorId && !creators.has(h.projectId) && (h.action === 'Proyecto creado' || h.action === 'Proyecto importado'))
      creators.set(h.projectId, h.actorId);
  return creators;
}

function normalizeFields(ws: Workspace, id: () => Id): Workspace {
  const labels = ws.labels ?? [];
  const creators = ws.projects.some((p) => p.createdBy === undefined) ? creatorsFromHistory(ws.history) : new Map<Id, Id>();
  return {
    ...ws,
    labels,
    templates: Array.isArray(ws.templates) ? ws.templates : defaultTemplates(labels, id),
    projects: ws.projects.map((p) => ({
      ...p,
      createdBy: p.createdBy !== undefined ? p.createdBy : (creators.get(p.id) ?? null),
      assigneeId: p.assigneeId ?? null,
      priority: p.priority ?? 'ninguna',
      labelIds: p.labelIds ?? [],
      comments: p.comments ?? [],
      activities: p.activities.map((a) => ({ ...a, assigneeId: a.assigneeId ?? null })),
      issues: p.issues.map((i) => ({ ...i, assigneeId: i.assigneeId ?? null, labelIds: i.labelIds ?? [], createdBy: i.createdBy ?? null })),
    })),
  };
}

/**
 * Lo nuevo que aún no tiene autor (creado, importado o copiado) queda a nombre de quien hizo la
 * acción. Devuelve el mismo objeto si no hay nada que marcar.
 */
function stampCreators(ws: Workspace, actorId: Id | null): Workspace {
  const pending = (p: Project) => p.createdBy === undefined || p.issues.some((i) => i.createdBy === undefined);
  if (!ws.projects.some(pending)) return ws;
  return {
    ...ws,
    projects: ws.projects.map((p) =>
      pending(p)
        ? {
            ...p,
            createdBy: p.createdBy === undefined ? actorId : p.createdBy,
            issues: p.issues.some((i) => i.createdBy === undefined)
              ? p.issues.map((i) => (i.createdBy === undefined ? { ...i, createdBy: actorId } : i))
              : p.issues,
          }
        : p,
    ),
  };
}

/**
 * Capacidad que le falta al actor para esta acción, o null si puede hacerla. El servidor la usa
 * para responder 403 con un motivo claro; `apply` aplica la misma regla.
 */
export function missingCapability(ws: Workspace, a: Action, actor: Actor | null): Capability | null {
  if (a.type === 'project/delete') {
    const p = ws.projects.find((x) => x.id === a.projectId);
    if (p && !can(actor, 'project.delete', { ownerId: p.createdBy ?? null })) return 'project.delete';
  }
  if (a.type === 'project/update' && (a.patch.assigneeId !== undefined || a.patch.memberIds !== undefined)) {
    // Lead y miembros deciden quién ve el proyecto: solo el lead (o quien lo creó, si aún no tiene lead) y los administradores.
    const p = ws.projects.find((x) => x.id === a.projectId);
    if (p && !can(actor, 'project.members', { ownerId: p.assigneeId ?? p.createdBy ?? null })) return 'project.members';
  }
  if (a.type === 'comment/delete') {
    const c = ws.projects.find((x) => x.id === a.projectId)?.comments.find((x) => x.id === a.commentId);
    if (c && !can(actor, 'comment.delete', { ownerId: c.authorId })) return 'comment.delete';
  }
  return null;
}

const same = (x: unknown, y: unknown) => (Array.isArray(x) && Array.isArray(y) ? JSON.stringify(x) === JSON.stringify(y) : x === y);

/** Applies the defined, changed fields of a patch and reports which keys changed. */
function applyPatch<T extends object>(before: T, patch: Partial<NoInfer<T>>): { after: T; keys: (keyof T)[] } {
  const keys = (Object.keys(patch) as (keyof T)[]).filter((k) => patch[k] !== undefined && !same(patch[k], before[k]));
  const after = { ...before };
  for (const k of keys) after[k] = patch[k] as T[keyof T];
  return { after, keys };
}

/** Inicio y fin de un proyecto: cualquiera puede faltar, pero si están los dos, inicio ≤ fin. */
export const datesInOrder = (start: string | null | undefined, end: string | null | undefined) => !start || !end || start <= end;

const replaceById = <T extends { id: Id }>(items: T[], next: T) => items.map((x) => (x.id === next.id ? next : x));

/** Trims a title-like field and drops it when empty, so blank edits never erase a name. */
function trimmed<T extends object, K extends keyof T>(patch: T, key: K): T {
  const value = patch[key];
  if (typeof value !== 'string') return patch;
  return { ...patch, [key]: value.trim() || undefined } as T;
}

function describeTarget(p: Project, t: ImageTarget): string | null {
  switch (t.kind) {
    case 'project':
      return 'la descripción';
    case 'activity': {
      const x = p.activities.find((i) => i.id === t.id);
      return x ? `la actividad «${x.title}»` : null;
    }
    case 'issue': {
      const x = p.issues.find((i) => i.id === t.id);
      return x ? `el issue «${x.title}»` : null;
    }
    case 'section': {
      const x = p.sections.find((i) => i.id === t.id);
      return x ? `la sección «${x.label}»` : null;
    }
  }
}

function editImages(p: Project, t: ImageTarget, edit: (ids: Id[]) => Id[]): Project {
  switch (t.kind) {
    case 'project':
      return { ...p, imageIds: edit(p.imageIds) };
    case 'activity':
      return { ...p, activities: p.activities.map((x) => (x.id === t.id ? { ...x, imageIds: edit(x.imageIds) } : x)) };
    case 'issue':
      return { ...p, issues: p.issues.map((x) => (x.id === t.id ? { ...x, imageIds: edit(x.imageIds) } : x)) };
    case 'section':
      return { ...p, sections: p.sections.map((x) => (x.id === t.id ? { ...x, imageIds: edit(x.imageIds) } : x)) };
  }
}

const snippet = (s: string, max = 60) => {
  const flat = s.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
};

interface Change {
  project: Project;
  action: string;
  detail: string;
}

/** Returns the next workspace. Every effective change appends at least one history entry. */
export function apply(ws: Workspace, a: Action, ctx: Ctx): Workspace {
  const next = applyAction(ws, a, ctx);
  // Toda issue nueva (creada, importada o copiada) recibe aquí su número y su autor, igual en
  // cliente y servidor.
  return next === ws ? ws : numberIssues(stampCreators(next, ctx.actor?.id ?? null));
}

/** Issue que llega de fuera: toma número nuevo en este grupo y queda a nombre de quien la importa. */
const asImported = ({ number: _n, createdBy: _c, ...i }: Issue): Issue => i;

/** Lo que llega de fuera (otro grupo, un archivo) toma números nuevos y el autor es quien lo importa. */
const withoutNumbers = ({ createdBy: _c, ...p }: Project): Project => ({ ...p, issues: p.issues.map(asImported) });

function applyAction(ws: Workspace, a: Action, ctx: Ctx): Workspace {
  const log = (project: Pick<Project, 'id' | 'name'> | null, action: string, detail: string): HistoryEntry => ({
    id: ctx.id(),
    at: ctx.now,
    projectId: project?.id ?? null,
    projectName: project?.name ?? null,
    actorId: ctx.actor?.id ?? null,
    actorName: ctx.actor?.name ?? null,
    action,
    detail,
  });
  const stateName = (id: Id) => ws.states.find((s) => s.id === id)?.name ?? 'estado desconocido';
  const labelNames = (ids: Id[]) =>
    ids
      .map((id) => ws.labels.find((l) => l.id === id)?.name)
      .filter(Boolean)
      .join(', ') || 'ninguna';

  /** Human description of changed fields, e.g. "responsable → Ana, prioridad → Alta". */
  const describe = <T extends object>(after: T, keys: (keyof T)[]) =>
    keys
      .map((k) => {
        const v = after[k] as unknown;
        switch (k) {
          case 'assigneeId':
            return `responsable → ${v ? ctx.userName(v as Id) : 'nadie'}`;
          case 'memberIds':
            return `miembros → ${(v as Id[]).map((id) => ctx.userName(id)).join(', ') || 'ninguno'}`;
          case 'priority':
            return `prioridad → ${PRIORITY_LABEL[v as Priority]}`;
          case 'status':
            return `estado → ${ISSUE_STATUS_LABEL[v as IssueStatus]}`;
          case 'labelIds':
            return `etiquetas → ${labelNames(v as Id[])}`;
          case 'dueDate':
            return `fecha límite → ${v ?? 'sin fecha'}`;
          case 'startDate':
            return `inicio → ${v ?? 'sin fecha'}`;
          case 'targetDate':
            return `fin → ${v ?? 'sin fecha'}`;
          case 'done':
            return v ? 'completada' : 'reabierta';
          default:
            return FIELD_LABEL[String(k)] ?? String(k);
        }
      })
      .join(', ');

  const changeProject = (projectId: Id, fn: (p: Project) => Change | null): Workspace => {
    const p = ws.projects.find((x) => x.id === projectId);
    if (!p) return ws;
    const change = fn(p);
    if (!change) return ws;
    const project = { ...change.project, updatedAt: ctx.now };
    return {
      ...ws,
      projects: replaceById(ws.projects, project),
      history: [...ws.history, log(project, change.action, change.detail)],
    };
  };
  const validLabels = (ids: Id[] | undefined) => ids?.filter((id) => ws.labels.some((l) => l.id === id));

  switch (a.type) {
    case 'project/create': {
      const name = a.name.trim();
      if (!name || !ws.states.some((s) => s.id === a.stateId) || ws.projects.some((p) => p.id === a.id)) return ws;
      const template = ws.templates.find((t) => t.id === a.templateId && t.kind === 'project');
      const project: Project = {
        id: a.id,
        name,
        stateId: a.stateId,
        description: a.description ?? '',
        imageIds: [],
        assigneeId: a.assigneeId ?? null,
        priority: a.priority ?? 'ninguna',
        labelIds: validLabels(a.labelIds) ?? [],
        memberIds: cleanMembers(a.memberIds, a.assigneeId),
        startDate: a.startDate ?? null,
        // Un fin anterior al inicio no se guarda (la base también lo impide).
        targetDate: datesInOrder(a.startDate, a.targetDate) ? (a.targetDate ?? null) : null,
        activities: (template?.activities ?? []).map((title) => ({
          id: ctx.id(),
          title,
          done: false,
          dueDate: null,
          notes: '',
          assigneeId: null,
          imageIds: [],
          createdAt: ctx.now,
        })),
        issues: (template?.issues ?? []).map((i) => ({
          id: ctx.id(),
          title: i.title,
          description: i.description,
          status: 'abierto',
          priority: i.priority,
          assigneeId: null,
          labelIds: [],
          imageIds: [],
          createdAt: ctx.now,
        })),
        sections: (template?.sections ?? []).map((s) => ({ id: ctx.id(), label: s.label, color: s.color, content: s.content, imageIds: [] })),
        comments: [],
        createdBy: ctx.actor?.id ?? null,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      };
      const extra = template ? ` · plantilla «${template.name}»` : '';
      return {
        ...ws,
        projects: [...ws.projects, project],
        history: [...ws.history, log(project, 'Proyecto creado', `En «${stateName(a.stateId)}»${extra}`)],
      };
    }

    case 'project/rename':
      return changeProject(a.projectId, (p) => {
        const name = a.name.trim();
        if (!name || name === p.name) return null;
        return { project: { ...p, name }, action: 'Proyecto renombrado', detail: `«${p.name}» → «${name}»` };
      });

    case 'project/describe':
      return changeProject(a.projectId, (p) => {
        if (a.description === p.description) return null;
        const length = a.description.trim().length;
        return {
          project: { ...p, description: a.description },
          action: 'Descripción actualizada',
          detail: length ? `${length} caracteres` : 'Descripción vaciada',
        };
      });

    case 'project/update':
      return changeProject(a.projectId, (p) => {
        // El lead no figura también como miembro (tampoco si el nuevo lead era miembro).
        const lead = a.patch.assigneeId === undefined ? p.assigneeId : a.patch.assigneeId;
        // Al ceder el lead, el anterior sigue como miembro (así no pierde de vista el proyecto).
        const handedOver = a.patch.assigneeId !== undefined && p.assigneeId && a.patch.assigneeId !== p.assigneeId ? [p.assigneeId] : [];
        const members = a.patch.memberIds ?? (a.patch.assigneeId === undefined ? undefined : [...(p.memberIds ?? []), ...handedOver]);
        const { after, keys } = applyPatch(p, {
          ...a.patch,
          labelIds: validLabels(a.patch.labelIds),
          memberIds: members === undefined ? undefined : cleanMembers(members, lead),
        });
        if (!keys.length || !datesInOrder(after.startDate, after.targetDate)) return null;
        return { project: after, action: 'Proyecto actualizado', detail: describe(after, keys) };
      });

    case 'project/delete': {
      const p = ws.projects.find((x) => x.id === a.projectId);
      // Solo quien lo creó o un administrador (tabla de capacidades compartida).
      if (!p || missingCapability(ws, a, ctx.actor)) return ws;
      return {
        ...ws,
        projects: ws.projects.filter((x) => x.id !== p.id),
        history: [...ws.history, log(p, 'Proyecto eliminado', `Estaba en «${stateName(p.stateId)}»`)],
      };
    }

    case 'project/move': {
      const p = ws.projects.find((x) => x.id === a.projectId);
      if (!p || !ws.states.some((s) => s.id === a.stateId) || a.beforeProjectId === p.id) return ws;
      const sameState = p.stateId === a.stateId;
      const rest = ws.projects.filter((x) => x.id !== p.id);
      let index = a.beforeProjectId ? rest.findIndex((x) => x.id === a.beforeProjectId) : -1;
      if (index < 0) index = rest.findLastIndex((x) => x.stateId === a.stateId) + 1 || rest.length;
      const moved = { ...p, stateId: a.stateId, updatedAt: sameState ? p.updatedAt : ctx.now };
      const projects = [...rest.slice(0, index), moved, ...rest.slice(index)];
      const order = (list: Project[]) =>
        list
          .filter((x) => x.stateId === a.stateId)
          .map((x) => x.id)
          .join();
      if (sameState && order(projects) === order(ws.projects)) return ws;
      const entry = sameState
        ? log(p, 'Proyecto reordenado', `Dentro de «${stateName(a.stateId)}»`)
        : log(p, 'Estado cambiado', `«${stateName(p.stateId)}» → «${stateName(a.stateId)}»`);
      return { ...ws, projects, history: [...ws.history, entry] };
    }

    case 'images/add': {
      const added = a.imageIds;
      return changeProject(a.projectId, (p) => {
        const label = describeTarget(p, a.target);
        if (!label || !added.length) return null;
        return {
          project: editImages(p, a.target, (ids) => [...ids, ...added.filter((id) => !ids.includes(id))]),
          action: added.length === 1 ? 'Imagen añadida' : 'Imágenes añadidas',
          detail: `${added.length} en ${label}`,
        };
      });
    }

    case 'images/remove': {
      const removed = a.imageId;
      return changeProject(a.projectId, (p) => {
        const label = describeTarget(p, a.target);
        if (!label) return null;
        return {
          project: editImages(p, a.target, (ids) => ids.filter((id) => id !== removed)),
          action: 'Imagen eliminada',
          detail: `De ${label}`,
        };
      });
    }

    case 'activity/add':
      return changeProject(a.projectId, (p) => {
        const title = a.title.trim();
        if (!title || p.activities.some((x) => x.id === a.id)) return null;
        const activity: Activity = {
          id: a.id,
          title,
          done: false,
          dueDate: null,
          notes: '',
          assigneeId: null,
          imageIds: [],
          createdAt: ctx.now,
        };
        return { project: { ...p, activities: [...p.activities, activity] }, action: 'Actividad añadida', detail: `«${title}»` };
      });

    case 'activity/update':
      return changeProject(a.projectId, (p) => {
        const before = p.activities.find((x) => x.id === a.activityId);
        if (!before) return null;
        const { after, keys } = applyPatch(before, trimmed(a.patch, 'title'));
        if (!keys.length) return null;
        const onlyDone = keys.length === 1 && keys[0] === 'done';
        return {
          project: { ...p, activities: replaceById(p.activities, after) },
          action: onlyDone ? (after.done ? 'Actividad completada' : 'Actividad reabierta') : 'Actividad editada',
          detail: onlyDone ? `«${after.title}»` : `«${after.title}»: ${describe(after, keys)}`,
        };
      });

    case 'activity/delete':
      return changeProject(a.projectId, (p) => {
        const x = p.activities.find((i) => i.id === a.activityId);
        if (!x) return null;
        return {
          project: { ...p, activities: p.activities.filter((i) => i.id !== x.id) },
          action: 'Actividad eliminada',
          detail: `«${x.title}»`,
        };
      });

    case 'issue/add':
      return changeProject(a.projectId, (p) => {
        const title = a.title.trim();
        if (!title || p.issues.some((x) => x.id === a.id)) return null;
        const issue: Issue = {
          id: a.id,
          title,
          description: a.description ?? '',
          status: a.status ?? 'abierto',
          priority: a.priority,
          assigneeId: a.assigneeId ?? null,
          labelIds: validLabels(a.labelIds) ?? [],
          imageIds: [],
          createdAt: ctx.now,
        };
        const extra = a.templateName ? ` · plantilla «${a.templateName}»` : '';
        return {
          project: { ...p, issues: [...p.issues, issue] },
          action: 'Issue creado',
          detail: `«${title}» (prioridad ${PRIORITY_LABEL[a.priority].toLowerCase()})${extra}`,
        };
      });

    case 'issue/update':
      return changeProject(a.projectId, (p) => {
        const before = p.issues.find((x) => x.id === a.issueId);
        if (!before) return null;
        const patch = trimmed({ ...a.patch, labelIds: validLabels(a.patch.labelIds) }, 'title');
        const { after, keys } = applyPatch(before, patch);
        if (!keys.length) return null;
        let action = 'Issue editado';
        let detail = `«${after.title}»: ${describe(after, keys)}`;
        if (keys.length === 1 && keys[0] === 'status') {
          action = 'Issue: estado cambiado';
          detail = `«${after.title}»: ${ISSUE_STATUS_LABEL[before.status]} → ${ISSUE_STATUS_LABEL[after.status]}`;
        } else if (keys.length === 1 && keys[0] === 'priority') {
          action = 'Issue: prioridad cambiada';
          detail = `«${after.title}»: ${PRIORITY_LABEL[before.priority]} → ${PRIORITY_LABEL[after.priority]}`;
        }
        return { project: { ...p, issues: replaceById(p.issues, after) }, action, detail };
      });

    case 'issue/delete':
      return changeProject(a.projectId, (p) => {
        const x = p.issues.find((i) => i.id === a.issueId);
        if (!x) return null;
        return {
          project: {
            ...p,
            issues: p.issues.filter((i) => i.id !== x.id),
            comments: p.comments.filter((c) => c.issueId !== x.id),
          },
          action: 'Issue eliminado',
          detail: `«${x.title}»`,
        };
      });

    case 'section/add':
      return changeProject(a.projectId, (p) => {
        const label = a.label.trim();
        if (!label || p.sections.some((x) => x.id === a.id)) return null;
        const section: CustomSection = { id: a.id, label, color: a.color, content: '', imageIds: [] };
        return {
          project: { ...p, sections: [...p.sections, section] },
          action: 'Sección personalizada creada',
          detail: `«${label}»`,
        };
      });

    case 'section/update':
      return changeProject(a.projectId, (p) => {
        const before = p.sections.find((x) => x.id === a.sectionId);
        if (!before) return null;
        const { after, keys } = applyPatch(before, trimmed(a.patch, 'label'));
        if (!keys.length) return null;
        const detail = keys.includes('label') ? `«${before.label}» → «${after.label}»` : `«${after.label}»: ${describe(after, keys)}`;
        return { project: { ...p, sections: replaceById(p.sections, after) }, action: 'Sección editada', detail };
      });

    case 'section/delete':
      return changeProject(a.projectId, (p) => {
        const x = p.sections.find((i) => i.id === a.sectionId);
        if (!x) return null;
        return {
          project: { ...p, sections: p.sections.filter((i) => i.id !== x.id) },
          action: 'Sección eliminada',
          detail: `«${x.label}»`,
        };
      });

    case 'comment/add':
      return changeProject(a.projectId, (p) => {
        const body = a.body.trim();
        const issue = a.issueId ? p.issues.find((i) => i.id === a.issueId) : null;
        if (!body || !ctx.actor || (a.issueId && !issue) || p.comments.some((c) => c.id === a.id)) return null;
        const comment: Comment = {
          id: a.id,
          issueId: a.issueId,
          authorId: ctx.actor.id,
          authorName: ctx.actor.name,
          body,
          mentions: [...new Set(a.mentions)],
          reactions: {},
          createdAt: ctx.now,
        };
        return {
          project: { ...p, comments: [...p.comments, comment] },
          action: 'Comentario añadido',
          detail: `${issue ? `En el issue «${issue.title}»` : 'En el proyecto'}: «${snippet(body)}»`,
        };
      });

    case 'comment/delete':
      return changeProject(a.projectId, (p) => {
        const c = p.comments.find((x) => x.id === a.commentId);
        // Autor o administrador: la regla vive en la tabla de capacidades compartida.
        if (!c || !ctx.actor || !can(ctx.actor, 'comment.delete', { ownerId: c.authorId })) return null;
        return {
          project: { ...p, comments: p.comments.filter((x) => x.id !== c.id) },
          action: 'Comentario eliminado',
          detail: `De ${c.authorName}: «${snippet(c.body)}»`,
        };
      });

    case 'comment/react':
      return changeProject(a.projectId, (p) => {
        const c = p.comments.find((x) => x.id === a.commentId);
        const actor = ctx.actor;
        if (!c || !actor || !REACTIONS.includes(a.emoji)) return null;
        const current = c.reactions[a.emoji] ?? [];
        const removing = current.includes(actor.id);
        const users = removing ? current.filter((id) => id !== actor.id) : [...current, actor.id];
        const reactions = { ...c.reactions, [a.emoji]: users };
        if (!users.length) delete reactions[a.emoji];
        return {
          project: { ...p, comments: replaceById(p.comments, { ...c, reactions }) },
          action: removing ? 'Reacción retirada' : 'Reacción añadida',
          detail: `${a.emoji} en el comentario de ${c.authorName}`,
        };
      });

    case 'state/add': {
      const name = a.name.trim();
      if (!name || ws.states.some((s) => s.id === a.id)) return ws;
      return {
        ...ws,
        states: [...ws.states, { id: a.id, name, color: a.color }],
        history: [...ws.history, log(null, 'Estado creado', `«${name}»`)],
      };
    }

    case 'state/update': {
      const before = ws.states.find((s) => s.id === a.stateId);
      if (!before) return ws;
      const { after, keys } = applyPatch(before, trimmed(a.patch, 'name'));
      if (!keys.length) return ws;
      const detail = keys.includes('name') ? `«${before.name}» → «${after.name}»` : `«${after.name}»: color`;
      return { ...ws, states: replaceById(ws.states, after), history: [...ws.history, log(null, 'Estado editado', detail)] };
    }

    case 'state/reorder': {
      const from = ws.states.findIndex((s) => s.id === a.stateId);
      const to = Math.max(0, Math.min(ws.states.length - 1, a.toIndex));
      if (from < 0 || from === to) return ws;
      const states = [...ws.states];
      const [state] = states.splice(from, 1);
      states.splice(to, 0, state);
      return {
        ...ws,
        states,
        history: [...ws.history, log(null, 'Estados reordenados', `«${state.name}» a la posición ${to + 1}`)],
      };
    }

    case 'state/delete': {
      const state = ws.states.find((s) => s.id === a.stateId);
      const target = ws.states.find((s) => s.id === a.moveToStateId);
      if (!state || !target || state.id === target.id) return ws;
      const moved = ws.projects.filter((p) => p.stateId === state.id);
      const summary = moved.length ? `; ${moved.length} proyecto(s) movido(s) a «${target.name}»` : '';
      return {
        ...ws,
        states: ws.states.filter((s) => s.id !== state.id),
        projects: ws.projects.map((p) => (p.stateId === state.id ? { ...p, stateId: target.id, updatedAt: ctx.now } : p)),
        history: [
          ...ws.history,
          ...moved.map((p) => log(p, 'Estado cambiado', `«${state.name}» → «${target.name}» (estado eliminado)`)),
          log(null, 'Estado eliminado', `«${state.name}»${summary}`),
        ],
      };
    }

    case 'label/add': {
      const name = a.name.trim();
      if (!name || ws.labels.some((l) => l.id === a.id || l.name.toLowerCase() === name.toLowerCase())) return ws;
      return {
        ...ws,
        labels: [...ws.labels, { id: a.id, name, color: a.color }],
        history: [...ws.history, log(null, 'Etiqueta creada', `«${name}»`)],
      };
    }

    case 'label/update': {
      const before = ws.labels.find((l) => l.id === a.labelId);
      if (!before) return ws;
      const { after, keys } = applyPatch(before, trimmed(a.patch, 'name'));
      if (!keys.length) return ws;
      const detail = keys.includes('name') ? `«${before.name}» → «${after.name}»` : `«${after.name}»: color`;
      return { ...ws, labels: replaceById(ws.labels, after), history: [...ws.history, log(null, 'Etiqueta editada', detail)] };
    }

    case 'label/delete': {
      const label = ws.labels.find((l) => l.id === a.labelId);
      if (!label) return ws;
      const strip = (ids: Id[]) => ids.filter((id) => id !== label.id);
      return {
        ...ws,
        labels: ws.labels.filter((l) => l.id !== label.id),
        templates: ws.templates.map((t) => ({ ...t, labelIds: strip(t.labelIds) })),
        projects: ws.projects.map((p) => ({
          ...p,
          labelIds: strip(p.labelIds),
          issues: p.issues.map((i) => ({ ...i, labelIds: strip(i.labelIds) })),
        })),
        history: [...ws.history, log(null, 'Etiqueta eliminada', `«${label.name}»`)],
      };
    }

    case 'template/add': {
      const t = a.template;
      if (!t.name.trim() || ws.templates.some((x) => x.id === t.id)) return ws;
      const template = { ...t, name: t.name.trim(), labelIds: validLabels(t.labelIds) ?? [] };
      return {
        ...ws,
        templates: [...ws.templates, template],
        history: [...ws.history, log(null, 'Plantilla creada', `«${template.name}» (${template.kind === 'issue' ? 'issue' : 'proyecto'})`)],
      };
    }

    case 'template/update': {
      const before = ws.templates.find((t) => t.id === a.templateId);
      if (!before) return ws;
      const { after, keys } = applyPatch(before, trimmed({ ...a.patch, labelIds: validLabels(a.patch.labelIds) }, 'name'));
      if (!keys.length) return ws;
      const detail = keys.includes('name') ? `«${before.name}» → «${after.name}»` : `«${after.name}»: ${describe(after, keys)}`;
      return { ...ws, templates: replaceById(ws.templates, after), history: [...ws.history, log(null, 'Plantilla editada', detail)] };
    }

    case 'template/delete': {
      const t = ws.templates.find((x) => x.id === a.templateId);
      if (!t) return ws;
      return {
        ...ws,
        templates: ws.templates.filter((x) => x.id !== t.id),
        history: [...ws.history, log(null, 'Plantilla eliminada', `«${t.name}»`)],
      };
    }

    case 'workspace/merge': {
      if (!a.projects.length && !a.states.length && !a.labels.length && !a.templates.length) return ws;
      return {
        ...ws,
        states: [...ws.states, ...a.states],
        labels: [...ws.labels, ...a.labels],
        templates: [...ws.templates, ...a.templates],
        projects: [...ws.projects, ...a.projects.map(withoutNumbers)],
        history: [
          ...ws.history,
          ...a.history,
          ...a.states.map((s) => log(null, 'Estado creado', `«${s.name}» (importación)`)),
          ...a.labels.map((l) => log(null, 'Etiqueta creada', `«${l.name}» (importación)`)),
          ...a.templates.map((t) => log(null, 'Plantilla creada', `«${t.name}» (importación)`)),
          ...a.projects.map((p) => log(p, 'Proyecto importado', `Desde ${a.source}`)),
        ],
      };
    }
  }
}

/** Images embedded in text as Markdown `![alt](img:<id>)`. */
export const IMAGE_TOKEN = /\(img:([A-Za-z0-9_-]{1,64})\)/g;

export const inlineImageIds = (text: string): Id[] => [...text.matchAll(IMAGE_TOKEN)].map((m) => m[1]);

/** First image of a project, used as the card cover. */
export const coverImageId = (p: Project): Id | null => p.imageIds[0] ?? inlineImageIds(p.description)[0] ?? null;

/** Builds a template from an existing issue or project ("guardar como plantilla"). */
export function templateFrom(kind: 'issue' | 'project', source: Project | Issue, name: string, id: Id): Template {
  if (kind === 'issue') {
    const i = source as Issue;
    return {
      id,
      kind,
      name,
      summary: '',
      title: i.title,
      description: i.description,
      priority: i.priority,
      labelIds: i.labelIds,
      activities: [],
      issues: [],
      sections: [],
    };
  }
  const p = source as Project;
  return {
    id,
    kind,
    name,
    summary: '',
    title: '',
    description: p.description,
    priority: p.priority,
    labelIds: p.labelIds,
    activities: p.activities.map((a) => a.title),
    issues: p.issues.map((i) => ({ title: i.title, description: i.description, priority: i.priority })),
    sections: p.sections.map((s) => ({ label: s.label, color: s.color, content: s.content })),
  };
}

/** Ids of users named as @username in a comment, restricted to the given candidates. */
export function extractMentions(body: string, candidates: { id: Id; username: string }[]): Id[] {
  const names = new Set([...body.matchAll(/@([\p{L}\p{N}._-]+)/gu)].map((m) => m[1].toLowerCase()));
  return candidates.filter((u) => names.has(u.username.toLowerCase())).map((u) => u.id);
}
