import { ISSUE_STATUSES, PRIORITIES, type Action, type ImageTarget } from './logic';
import type { Id, Priority, SavedView, Template, TemplateIssue, TemplateSection, ViewFilters } from './types';

export class ValidationError extends Error {}

const MAX_TEXT = 100_000;
const MAX_NAME = 200;

const fail = (what: string): never => {
  throw new ValidationError(`Dato inválido: ${what}`);
};

const obj = (v: unknown, what: string): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(what);

const id = (v: unknown, what = 'id'): Id => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : fail(what));

const text = (v: unknown, what: string, max = MAX_TEXT): string => (typeof v === 'string' && v.length <= max ? v : fail(what));

const name = (v: unknown, what: string) => text(v, what, MAX_NAME);

const bool = (v: unknown, what: string): boolean => (typeof v === 'boolean' ? v : fail(what));

const int = (v: unknown, what: string): number => (Number.isInteger(v) ? (v as number) : fail(what));

const color = (v: unknown): string => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fail('color'));

const ids = (v: unknown, what: string): Id[] => (Array.isArray(v) && v.length <= 500 ? v.map((x) => id(x, what)) : fail(what));

const oneOf = <T extends string>(v: unknown, options: readonly T[], what: string): T => (options.includes(v as T) ? (v as T) : fail(what));

const nullableId = (v: unknown, what: string): Id | null => (v === null ? null : id(v, what));

const date = (v: unknown): string | null => (v === null ? null : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fail('fecha'));

/** Copies only the present keys, validating each one. */
function patch<T extends object>(raw: unknown, fields: { [K in keyof T]-?: (v: unknown) => T[K] }): T {
  const src = obj(raw, 'cambios');
  const out = {} as T;
  for (const key of Object.keys(fields) as (keyof T)[]) {
    if (src[key as string] !== undefined) out[key] = fields[key](src[key as string]);
  }
  return out;
}

const list = <T>(v: unknown, what: string, max: number, item: (x: unknown) => T): T[] => (Array.isArray(v) && v.length <= max ? v.map(item) : fail(what));

const templateIssue = (v: unknown): TemplateIssue => {
  const o = obj(v, 'issue de plantilla');
  return {
    title: name(o.title, 'título'),
    description: text(o.description ?? '', 'descripción'),
    priority: oneOf(o.priority ?? 'media', PRIORITIES, 'prioridad'),
  };
};

const templateSection = (v: unknown): TemplateSection => {
  const o = obj(v, 'sección de plantilla');
  return { label: name(o.label, 'nombre'), color: color(o.color ?? '#8b5cf6'), content: text(o.content ?? '', 'contenido') };
};

const TEMPLATE_FIELDS = {
  name: (v: unknown) => name(v, 'nombre'),
  summary: (v: unknown) => text(v, 'resumen', 300),
  title: (v: unknown) => name(v, 'título'),
  description: (v: unknown) => text(v, 'descripción'),
  priority: (v: unknown) => oneOf(v, PRIORITIES, 'prioridad'),
  labelIds: (v: unknown) => ids(v, 'etiquetas'),
  activities: (v: unknown) => list(v, 'actividades', 200, (x) => name(x, 'actividad')),
  issues: (v: unknown) => list(v, 'issues', 100, templateIssue),
  sections: (v: unknown) => list(v, 'secciones', 30, templateSection),
};

function template(raw: unknown): Template {
  const t = obj(raw, 'plantilla');
  return {
    id: id(t.id),
    kind: oneOf(t.kind, ['issue', 'project'] as const, 'tipo de plantilla'),
    name: TEMPLATE_FIELDS.name(t.name),
    summary: TEMPLATE_FIELDS.summary(t.summary ?? ''),
    title: TEMPLATE_FIELDS.title(t.title ?? ''),
    description: TEMPLATE_FIELDS.description(t.description ?? ''),
    priority: TEMPLATE_FIELDS.priority(t.priority ?? 'ninguna'),
    labelIds: TEMPLATE_FIELDS.labelIds(t.labelIds ?? []),
    activities: TEMPLATE_FIELDS.activities(t.activities ?? []),
    issues: TEMPLATE_FIELDS.issues(t.issues ?? []),
    sections: TEMPLATE_FIELDS.sections(t.sections ?? []),
  };
}

function target(raw: unknown): ImageTarget {
  const t = obj(raw, 'destino');
  if (t.kind === 'project') return { kind: 'project' };
  return { kind: oneOf(t.kind, ['activity', 'issue', 'section'] as const, 'destino'), id: id(t.id) };
}

/**
 * Validates an action sent by a client. Only actions a client may perform are accepted;
 * `workspace/merge` is produced by the server's import endpoint.
 */
export function parseClientAction(raw: unknown): Action {
  const a = obj(raw, 'acción');
  const projectId = () => id(a.projectId, 'proyecto');
  switch (a.type) {
    case 'project/create':
      return {
        type: a.type,
        id: id(a.id),
        name: name(a.name, 'nombre'),
        stateId: id(a.stateId, 'estado'),
        description: a.description === undefined ? undefined : text(a.description, 'descripción'),
        priority: a.priority === undefined ? undefined : oneOf(a.priority, PRIORITIES, 'prioridad'),
        assigneeId: a.assigneeId === undefined ? undefined : nullableId(a.assigneeId, 'responsable'),
        labelIds: a.labelIds === undefined ? undefined : ids(a.labelIds, 'etiquetas'),
        memberIds: a.memberIds === undefined ? undefined : ids(a.memberIds, 'miembros'),
        startDate: a.startDate === undefined ? undefined : date(a.startDate),
        targetDate: a.targetDate === undefined ? undefined : date(a.targetDate),
        templateId: a.templateId == null ? null : id(a.templateId, 'plantilla'),
      };
    case 'project/rename':
      return { type: a.type, projectId: projectId(), name: name(a.name, 'nombre') };
    case 'project/describe':
      return { type: a.type, projectId: projectId(), description: text(a.description, 'descripción') };
    case 'project/update':
      return {
        type: a.type,
        projectId: projectId(),
        patch: patch(a.patch, {
          assigneeId: (v) => nullableId(v, 'responsable'),
          priority: (v) => oneOf(v, PRIORITIES, 'prioridad'),
          labelIds: (v) => ids(v, 'etiquetas'),
          startDate: date,
          targetDate: date,
          memberIds: (v) => ids(v, 'miembros'),
        }),
      };
    case 'project/delete':
      return { type: a.type, projectId: projectId() };
    case 'project/move':
      return {
        type: a.type,
        projectId: projectId(),
        stateId: id(a.stateId, 'estado'),
        beforeProjectId: nullableId(a.beforeProjectId ?? null, 'posición'),
      };
    case 'images/add':
      return { type: a.type, projectId: projectId(), target: target(a.target), imageIds: ids(a.imageIds, 'imágenes') };
    case 'images/remove':
      return { type: a.type, projectId: projectId(), target: target(a.target), imageId: id(a.imageId, 'imagen') };
    case 'activity/add':
      return { type: a.type, projectId: projectId(), id: id(a.id), title: name(a.title, 'título') };
    case 'activity/update':
      return {
        type: a.type,
        projectId: projectId(),
        activityId: id(a.activityId, 'actividad'),
        patch: patch(a.patch, {
          title: (v) => name(v, 'título'),
          done: (v) => bool(v, 'completada'),
          dueDate: date,
          notes: (v) => text(v, 'notas'),
          assigneeId: (v) => nullableId(v, 'responsable'),
        }),
      };
    case 'activity/delete':
      return { type: a.type, projectId: projectId(), activityId: id(a.activityId, 'actividad') };
    case 'issue/add':
      return {
        type: a.type,
        projectId: projectId(),
        id: id(a.id),
        title: name(a.title, 'título'),
        priority: oneOf<Priority>(a.priority, PRIORITIES, 'prioridad'),
        description: a.description === undefined ? undefined : text(a.description, 'descripción'),
        status: a.status === undefined ? undefined : oneOf(a.status, ISSUE_STATUSES, 'estado'),
        assigneeId: a.assigneeId === undefined ? undefined : nullableId(a.assigneeId, 'responsable'),
        labelIds: a.labelIds === undefined ? undefined : ids(a.labelIds, 'etiquetas'),
        templateName: a.templateName == null ? null : name(a.templateName, 'plantilla'),
      };
    case 'issue/update':
      return {
        type: a.type,
        projectId: projectId(),
        issueId: id(a.issueId, 'issue'),
        patch: patch(a.patch, {
          title: (v) => name(v, 'título'),
          description: (v) => text(v, 'descripción'),
          status: (v) => oneOf(v, ISSUE_STATUSES, 'estado'),
          priority: (v) => oneOf(v, PRIORITIES, 'prioridad'),
          assigneeId: (v) => nullableId(v, 'responsable'),
          labelIds: (v) => ids(v, 'etiquetas'),
        }),
      };
    case 'issue/delete':
      return { type: a.type, projectId: projectId(), issueId: id(a.issueId, 'issue') };
    case 'section/add':
      return { type: a.type, projectId: projectId(), id: id(a.id), label: name(a.label, 'nombre'), color: color(a.color) };
    case 'section/update':
      return {
        type: a.type,
        projectId: projectId(),
        sectionId: id(a.sectionId, 'sección'),
        patch: patch(a.patch, {
          label: (v) => name(v, 'nombre'),
          color,
          content: (v) => text(v, 'contenido'),
        }),
      };
    case 'section/delete':
      return { type: a.type, projectId: projectId(), sectionId: id(a.sectionId, 'sección') };
    case 'comment/add':
      return {
        type: a.type,
        projectId: projectId(),
        id: id(a.id),
        issueId: nullableId(a.issueId ?? null, 'issue'),
        body: text(a.body, 'comentario', 20_000),
        mentions: ids(a.mentions ?? [], 'menciones'),
      };
    case 'comment/delete':
      return { type: a.type, projectId: projectId(), commentId: id(a.commentId, 'comentario') };
    case 'comment/react':
      return { type: a.type, projectId: projectId(), commentId: id(a.commentId, 'comentario'), emoji: name(a.emoji, 'reacción') };
    case 'state/add':
      return { type: a.type, id: id(a.id), name: name(a.name, 'nombre'), color: color(a.color) };
    case 'state/update':
      return {
        type: a.type,
        stateId: id(a.stateId, 'estado'),
        patch: patch(a.patch, { name: (v) => name(v, 'nombre'), color }),
      };
    case 'state/reorder':
      return { type: a.type, stateId: id(a.stateId, 'estado'), toIndex: int(a.toIndex, 'posición') };
    case 'state/delete':
      return { type: a.type, stateId: id(a.stateId, 'estado'), moveToStateId: id(a.moveToStateId, 'estado destino') };
    case 'label/add':
      return { type: a.type, id: id(a.id), name: name(a.name, 'nombre'), color: color(a.color) };
    case 'label/update':
      return {
        type: a.type,
        labelId: id(a.labelId, 'etiqueta'),
        patch: patch(a.patch, { name: (v) => name(v, 'nombre'), color }),
      };
    case 'label/delete':
      return { type: a.type, labelId: id(a.labelId, 'etiqueta') };
    case 'template/add':
      return { type: a.type, template: template(a.template) };
    case 'template/update':
      return { type: a.type, templateId: id(a.templateId, 'plantilla'), patch: patch(a.patch, TEMPLATE_FIELDS) };
    case 'template/delete':
      return { type: a.type, templateId: id(a.templateId, 'plantilla') };
    default:
      return fail('tipo de acción');
  }
}

export function parseViews(raw: unknown): SavedView[] {
  if (!Array.isArray(raw) || raw.length > 100) return fail('vistas');
  return raw.map((v) => {
    const view = obj(v, 'vista');
    const f = obj(view.filters, 'filtros');
    // Una pestaña abierta con la versión anterior aún envía un valor por filtro (`assignee: 'todos'`).
    const legacy = (single: unknown, none: unknown): unknown[] => (single == null || single === none ? [] : [single]);
    const filters: ViewFilters = {
      groupId: nullableId(f.groupId ?? null, 'grupo'),
      assignees: list(f.assignees ?? legacy(f.assignee, 'todos'), 'responsable', 100, (x) => name(x, 'responsable')),
      priorities: list(f.priorities ?? legacy(f.priority, 'todas'), 'prioridad', 20, (x) => oneOf(x, PRIORITIES, 'prioridad')),
      labels: list(f.labels ?? legacy(f.label, ''), 'etiqueta', 100, (x) => name(x, 'etiqueta')),
      text: name(f.text ?? '', 'texto'),
    };
    return {
      id: id(view.id),
      name: name(view.name, 'nombre'),
      layout: oneOf(view.layout, ['tablero', 'lista'] as const, 'diseño'),
      filters,
    };
  });
}

export const parseName = name;
export const parseColor = color;
export const parseId = id;
export const parseObject = obj;
