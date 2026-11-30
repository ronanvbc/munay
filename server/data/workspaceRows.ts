import type {
  Activity,
  Comment,
  CustomSection,
  HistoryEntry,
  Id,
  Issue,
  Label,
  Priority,
  Project,
  ProjectState,
  Template,
  Workspace,
} from '../../shared/types';

/**
 * Traducción entre el espacio de trabajo en memoria (lo que usa la lógica compartida) y las tablas
 * relacionales (V005). Sin acceso a la base: así se prueba sin servidor SQL.
 */

type Row = Record<string, unknown>;

const str = (v: unknown) => (v == null ? '' : String(v));
const optStr = (v: unknown) => (v == null ? null : String(v));
const num = (v: unknown) => (v == null ? 0 : Number(v));

/** Agrupa filas por una columna conservando el orden en que llegan (el procedimiento ya ordena). */
function byKey(rows: Row[], key: string): Map<string, Row[]> {
  const out = new Map<string, Row[]>();
  for (const r of rows) {
    const k = str(r[key]);
    const list = out.get(k);
    if (list) list.push(r);
    else out.set(k, [r]);
  }
  return out;
}

const ids = (m: Map<string, Row[]>, owner: string, column: string): Id[] => (m.get(owner) ?? []).map((r) => str(r[column]));

/** Monta el espacio de trabajo a partir de los conjuntos de resultados de `usp_workspace_get`. */
export function workspaceFromRows(sets: Row[][]): Workspace {
  const [
    group,
    states,
    labels,
    templates,
    templateLabels,
    projects,
    projectLabels,
    projectImages,
    activities,
    activityImages,
    issues,
    issueLabels,
    issueImages,
    sections,
    sectionImages,
    comments,
    mentions,
    reactions,
    history,
    projectMembers = [],
  ] = sets;
  const pMembers = byKey(projectMembers, 'project_id');
  const tplLabels = byKey(templateLabels, 'template_id');
  const pLabels = byKey(projectLabels, 'project_id');
  const pImages = byKey(projectImages, 'project_id');
  const aByProject = byKey(activities, 'project_id');
  const aImages = byKey(activityImages, 'activity_id');
  const iByProject = byKey(issues, 'project_id');
  const iLabels = byKey(issueLabels, 'issue_id');
  const iImages = byKey(issueImages, 'issue_id');
  const sByProject = byKey(sections, 'project_id');
  const sImages = byKey(sectionImages, 'section_id');
  const cByProject = byKey(comments, 'project_id');
  const cMentions = byKey(mentions, 'comment_id');
  const cReactions = byKey(reactions, 'comment_id');

  const toActivity = (r: Row): Activity => ({
    id: str(r.id),
    title: str(r.title),
    done: num(r.done) === 1,
    dueDate: optStr(r.due_date),
    notes: str(r.notes),
    assigneeId: optStr(r.assignee_id),
    imageIds: ids(aImages, str(r.id), 'image_id'),
    createdAt: num(r.created_at),
  });

  const toIssue = (r: Row): Issue => {
    const issue: Issue = {
      id: str(r.id),
      number: num(r.number),
      title: str(r.title),
      description: str(r.description),
      status: str(r.status) as Issue['status'],
      priority: str(r.priority) as Priority,
      assigneeId: optStr(r.assignee_id),
      labelIds: ids(iLabels, str(r.id), 'label_id'),
      imageIds: ids(iImages, str(r.id), 'image_id'),
      createdBy: optStr(r.created_by),
      createdAt: num(r.created_at),
    };
    if (r.external_id != null) issue.externalId = str(r.external_id);
    return issue;
  };

  const toSection = (r: Row): CustomSection => ({
    id: str(r.id),
    label: str(r.label),
    color: str(r.color),
    content: str(r.content),
    imageIds: ids(sImages, str(r.id), 'image_id'),
  });

  const toComment = (r: Row): Comment => {
    const reacted: Record<string, Id[]> = {};
    for (const x of cReactions.get(str(r.id)) ?? []) (reacted[str(x.emoji)] ??= []).push(str(x.user_id));
    return {
      id: str(r.id),
      issueId: optStr(r.issue_id),
      authorId: str(r.author_id),
      authorName: str(r.author_name),
      body: str(r.body),
      mentions: ids(cMentions, str(r.id), 'user_id'),
      reactions: reacted,
      createdAt: num(r.created_at),
    };
  };

  const toProject = (r: Row): Project => {
    const id = str(r.id);
    return {
      id,
      name: str(r.name),
      stateId: str(r.state_id),
      description: str(r.description),
      imageIds: ids(pImages, id, 'image_id'),
      assigneeId: optStr(r.assignee_id),
      priority: str(r.priority) as Priority,
      labelIds: ids(pLabels, id, 'label_id'),
      startDate: optStr(r.start_date),
      targetDate: optStr(r.target_date),
      memberIds: ids(pMembers, id, 'user_id'),
      activities: (aByProject.get(id) ?? []).map(toActivity),
      issues: (iByProject.get(id) ?? []).map(toIssue),
      sections: (sByProject.get(id) ?? []).map(toSection),
      comments: (cByProject.get(id) ?? []).map(toComment),
      createdBy: optStr(r.created_by),
      createdAt: num(r.created_at),
      updatedAt: num(r.updated_at),
    };
  };

  const named = (r: Row): ProjectState & Label => ({ id: str(r.id), name: str(r.name), color: str(r.color) });

  return {
    version: 2,
    states: states.map(named),
    labels: labels.map(named),
    templates: templates.map(
      (r): Template => ({
        id: str(r.id),
        kind: str(r.kind) as Template['kind'],
        name: str(r.name),
        summary: str(r.summary),
        title: str(r.title),
        description: str(r.description),
        priority: str(r.priority) as Priority,
        labelIds: ids(tplLabels, str(r.id), 'label_id'),
        activities: JSON.parse(str(r.activities) || '[]') as string[],
        issues: JSON.parse(str(r.issues) || '[]') as Template['issues'],
        sections: JSON.parse(str(r.sections) || '[]') as Template['sections'],
      }),
    ),
    projects: projects.map(toProject),
    history: history.map(
      (r): HistoryEntry => ({
        id: str(r.id),
        at: num(r.at),
        projectId: optStr(r.project_id),
        projectName: optStr(r.project_name),
        actorId: optStr(r.actor_id),
        actorName: optStr(r.actor_name),
        action: str(r.action),
        detail: str(r.detail),
      }),
    ),
    issueCounter: num(group[0]?.issue_counter),
  };
}

/**
 * Documento para `usp_workspace_save`. La lógica nunca modifica un objeto: crea uno nuevo. Por eso
 * un proyecto que es el mismo objeto que antes no cambió y no hace falta enviarlo. Sin `before`
 * (primera vez, o tras un error) se envía todo.
 */
export function workspacePayload(before: Workspace | undefined, after: Workspace) {
  const previous = new Map((before?.projects ?? []).map((p) => [p.id, p]));
  const known = before ? new Set(before.history.map((h) => h.id)) : null;
  return {
    issueCounter: after.issueCounter ?? 0,
    states: after.states,
    labels: after.labels,
    templates: after.templates,
    projectIds: after.projects.map((p) => p.id),
    projects: after.projects.filter((p) => previous.get(p.id) !== p),
    history: after.history.map((h, position) => ({ ...h, position })).filter((h) => !known?.has(h.id)),
  };
}
