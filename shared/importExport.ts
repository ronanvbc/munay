import type { Activity, Comment, CustomSection, HistoryEntry, Id, Issue, Label, Project, ProjectState, Template, Workspace } from './types';
import { datesInOrder, IMAGE_TOKEN, inlineImageIds, ISSUE_STATUSES, PALETTE, PRIORITIES, REACTIONS } from './logic';

export interface ExportedImage {
  name: string;
  type: string;
  dataUrl: string;
}

/** Self-contained exchange file: projects, the states and labels they use, their history and images. */
export interface MunayFile {
  format: 'munay';
  version: 2;
  exportedAt: string;
  states: ProjectState[];
  labels: Label[];
  /** Only in whole-group exports. */
  templates?: Template[];
  projects: Project[];
  history: HistoryEntry[];
  images: Record<Id, ExportedImage>;
}

export interface ImportPlan {
  /** States, labels and templates that do not exist yet (matched by name, case-insensitive). */
  newStates: ProjectState[];
  newLabels: Label[];
  newTemplates: Template[];
  projects: Project[];
  history: HistoryEntry[];
  images: (ExportedImage & { id: Id })[];
}

export class ImportError extends Error {}

/** Attached images plus images embedded in any text of the project. */
function projectImageIds(p: Project): Id[] {
  return [
    ...p.imageIds,
    ...inlineImageIds(p.description),
    ...p.activities.flatMap((x) => [...x.imageIds, ...inlineImageIds(x.notes)]),
    ...p.issues.flatMap((x) => [...x.imageIds, ...inlineImageIds(x.description)]),
    ...p.sections.flatMap((x) => [...x.imageIds, ...inlineImageIds(x.content)]),
    ...p.comments.flatMap((c) => inlineImageIds(c.body)),
  ];
}

export const collectImageIds = (projects: Project[]): Id[] => [...new Set(projects.flatMap(projectImageIds))];

/** Builds an export of the whole workspace (projectIds null) or of the selected projects. */
export function buildExport(ws: Workspace, projectIds: Id[] | null, images: Record<Id, ExportedImage>, exportedAt: Date): MunayFile {
  const selected = projectIds ? new Set(projectIds) : null;
  const projects = selected ? ws.projects.filter((p) => selected.has(p.id)) : ws.projects;
  const usedStates = new Set(projects.map((p) => p.stateId));
  const usedLabels = new Set(projects.flatMap((p) => [...p.labelIds, ...p.issues.flatMap((i) => i.labelIds)]));
  return {
    format: 'munay',
    version: 2,
    exportedAt: exportedAt.toISOString(),
    states: selected ? ws.states.filter((s) => usedStates.has(s.id)) : ws.states,
    labels: selected ? ws.labels.filter((l) => usedLabels.has(l.id)) : ws.labels,
    ...(selected ? {} : { templates: ws.templates }),
    projects,
    history: selected ? ws.history.filter((h) => h.projectId !== null && selected.has(h.projectId)) : ws.history,
    images: Object.fromEntries(collectImageIds(projects).flatMap((id) => (images[id] ? [[id, images[id]] as const] : []))),
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const records = (v: unknown) => list(v).filter(isObj);
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);
const color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : PALETTE[0]);

/** Maps named items (states, labels) onto existing ones by name, creating the missing ones. */
function matchByName<T extends { id: Id; name: string; color: string }>(raw: unknown, existing: T[], newId: () => Id) {
  const created: T[] = [];
  const map = new Map<string, Id>();
  for (const s of records(raw)) {
    const name = str(s.name).trim().slice(0, 200);
    if (typeof s.id !== 'string' || !name) continue;
    const match = [...existing, ...created].find((x) => x.name.trim().toLowerCase() === name.toLowerCase());
    if (match) {
      map.set(s.id, match.id);
    } else {
      const item = { id: newId(), name, color: color(s.color) } as T;
      created.push(item);
      map.set(s.id, item.id);
    }
  }
  return { created, map };
}

/**
 * Validates an exchange file and prepares it for merging into `ws`: every project, item and image
 * gets a fresh id so imports never collide with existing data, states and labels are matched by
 * name, and assignees or mentions outside `people` (the receiving group) are dropped.
 */
export function planImport(raw: unknown, ws: Workspace, newId: () => Id, now: number, people: Set<Id>): ImportPlan {
  if (!isObj(raw) || raw.format !== 'munay') throw new ImportError('El archivo no es una exportación de Munay.');
  if (raw.version !== 1 && raw.version !== 2) throw new ImportError(`Versión de archivo no soportada: ${String(raw.version)}.`);

  const states = matchByName<ProjectState>(raw.states, ws.states, newId);
  const labels = matchByName<Label>(raw.labels, ws.labels, newId);
  const fallbackState = ws.states[0]?.id ?? states.created[0]?.id;
  if (!fallbackState) throw new ImportError('No hay ningún estado al que asignar los proyectos.');

  const imageMap = new Map<string, Id>();
  const allImages: ImportPlan['images'] = [];
  for (const [oldId, img] of Object.entries(isObj(raw.images) ? raw.images : {})) {
    if (!isObj(img) || !str(img.dataUrl).startsWith('data:image/')) continue;
    const id = newId();
    imageMap.set(oldId, id);
    allImages.push({ id, name: str(img.name, 'imagen').slice(0, 200), type: str(img.type, 'image/png'), dataUrl: str(img.dataUrl) });
  }
  const images = (v: unknown) => list(v).flatMap((x) => (typeof x === 'string' && imageMap.has(x) ? [imageMap.get(x)!] : []));
  /** Text with embedded images pointing at their new ids. */
  const rich = (v: unknown) => str(v).replace(IMAGE_TOKEN, (token, old: string) => (imageMap.has(old) ? `(img:${imageMap.get(old)})` : token));
  const labelIds = (v: unknown) => list(v).flatMap((x) => (typeof x === 'string' && labels.map.has(x) ? [labels.map.get(x)!] : []));
  const person = (v: unknown) => (typeof v === 'string' && people.has(v) ? v : null);
  const priority = (v: unknown, fallback: (typeof PRIORITIES)[number]) => oneOf(v, PRIORITIES, fallback);

  const projectMap = new Map<string, Id>();
  const projects: Project[] = [];
  for (const p of records(raw.projects)) {
    const name = str(p.name).trim().slice(0, 200);
    if (!name) continue;
    const id = newId();
    if (typeof p.id === 'string') projectMap.set(p.id, id);
    const createdAt = num(p.createdAt, now);
    const issueMap = new Map<string, Id>();
    const activities: Activity[] = records(p.activities).map((x) => ({
      id: newId(),
      title: str(x.title).trim() || 'Actividad sin título',
      done: x.done === true,
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(str(x.dueDate)) ? str(x.dueDate) : null,
      notes: rich(x.notes),
      assigneeId: person(x.assigneeId),
      imageIds: images(x.imageIds),
      createdAt: num(x.createdAt, createdAt),
    }));
    const issues: Issue[] = records(p.issues).map((x) => {
      const issueId = newId();
      if (typeof x.id === 'string') issueMap.set(x.id, issueId);
      return {
        id: issueId,
        title: str(x.title).trim() || 'Issue sin título',
        description: rich(x.description),
        status: oneOf(x.status, ISSUE_STATUSES, 'abierto'),
        priority: priority(x.priority, 'media'),
        assigneeId: person(x.assigneeId),
        labelIds: labelIds(x.labelIds),
        imageIds: images(x.imageIds),
        createdAt: num(x.createdAt, createdAt),
        externalId: typeof x.externalId === 'string' ? x.externalId.slice(0, 100) : null,
      };
    });
    const sections: CustomSection[] = records(p.sections).map((x) => ({
      id: newId(),
      label: str(x.label).trim().slice(0, 200) || 'Sección',
      color: color(x.color),
      content: rich(x.content),
      imageIds: images(x.imageIds),
    }));
    const comments: Comment[] = records(p.comments).flatMap((c) => {
      const body = rich(c.body).trim();
      const issueId = c.issueId == null ? null : issueMap.get(str(c.issueId));
      if (!body || issueId === undefined) return [];
      const reactions: Record<string, Id[]> = {};
      for (const [emoji, users] of Object.entries(isObj(c.reactions) ? c.reactions : {})) {
        const kept = list(users).filter((u): u is Id => typeof u === 'string' && people.has(u));
        if (REACTIONS.includes(emoji) && kept.length) reactions[emoji] = kept;
      }
      const authorId = str(c.authorId);
      return [
        {
          id: newId(),
          issueId,
          authorId: people.has(authorId) ? authorId : '',
          authorName: str(c.authorName, 'Desconocido'),
          body,
          mentions: list(c.mentions).filter((u): u is Id => typeof u === 'string' && people.has(u)),
          reactions,
          createdAt: num(c.createdAt, createdAt),
        },
      ];
    });
    const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : null);
    const startDate = day(p.startDate);
    const targetDate = day(p.targetDate);
    projects.push({
      id,
      name,
      startDate,
      targetDate: datesInOrder(startDate, targetDate) ? targetDate : null,
      memberIds: list(p.memberIds).filter((u): u is Id => typeof u === 'string' && people.has(u)),
      stateId: states.map.get(str(p.stateId)) ?? fallbackState,
      description: rich(p.description),
      imageIds: images(p.imageIds),
      assigneeId: person(p.assigneeId),
      priority: priority(p.priority, 'ninguna'),
      labelIds: labelIds(p.labelIds),
      activities,
      issues,
      sections,
      comments,
      createdAt,
      updatedAt: num(p.updatedAt, createdAt),
    });
  }
  if (!projects.length) throw new ImportError('El archivo no contiene proyectos válidos.');

  const history: HistoryEntry[] = records(raw.history).flatMap((h) => {
    const projectId = projectMap.get(str(h.projectId));
    if (!projectId) return [];
    return [
      {
        id: newId(),
        at: num(h.at, now),
        projectId,
        projectName: str(h.projectName) || null,
        actorId: null,
        actorName: str(h.actorName) || null,
        action: str(h.action, 'Acción'),
        detail: str(h.detail),
      },
    ];
  });

  const newTemplates: Template[] = records(raw.templates).flatMap((t) => {
    const name = str(t.name).trim().slice(0, 200);
    const kind = t.kind === 'project' ? 'project' : t.kind === 'issue' ? 'issue' : null;
    if (!name || !kind || ws.templates.some((x) => x.kind === kind && x.name.toLowerCase() === name.toLowerCase())) return [];
    return [
      {
        id: newId(),
        kind,
        name,
        summary: str(t.summary).slice(0, 300),
        title: str(t.title).slice(0, 200),
        description: rich(t.description),
        priority: priority(t.priority, 'ninguna'),
        labelIds: labelIds(t.labelIds),
        activities: list(t.activities)
          .filter((x): x is string => typeof x === 'string')
          .map((x) => x.slice(0, 200)),
        issues: records(t.issues).map((i) => ({
          title: str(i.title).slice(0, 200) || 'Issue',
          description: rich(i.description),
          priority: priority(i.priority, 'media'),
        })),
        sections: records(t.sections).map((s) => ({ label: str(s.label).slice(0, 200) || 'Sección', color: color(s.color), content: rich(s.content) })),
      },
    ];
  });

  const referenced = new Set([...collectImageIds(projects), ...newTemplates.flatMap((t) => inlineImageIds(t.description))]);
  return {
    newStates: states.created,
    newLabels: labels.created,
    newTemplates,
    projects,
    history,
    images: allImages.filter((i) => referenced.has(i.id)),
  };
}
