import { randomUUID } from 'node:crypto';
import { normalizeFilters } from '../../../shared/filters';
import { ImportError, planImport } from '../../../shared/importExport';
import { apply, missingCapability, type Action } from '../../../shared/logic';
import { notificationsFor } from '../../../shared/notify';
import { canSeeProject, visibleWorkspace } from '../../../shared/projectAccess';
import { explainCapability } from '../../../shared/permissions';
import type { Bootstrap, Id, Workspace } from '../../../shared/types';
import { parseClientAction, parseId, parseName } from '../../../shared/validate';
import { toQaRepo, toSelf, toUser } from '../../data/repo';
import { HttpError } from '../../http/errors';
import { readJson, type RouteDef } from '../../http/request';
import { sniffImage } from '../../security/auth';
import type { AppContext } from '../context';
import { IMAGE_LIMIT, IMAGE_TYPES } from '../files/limits';
import { stripImages } from './importImages';

const IMPORT_LIMIT = 80 * 1024 * 1024;

/** Datos iniciales, acciones sobre el espacio de trabajo de un grupo, importaciones e Inbox. */
export function groupRoutes(app: AppContext): RouteDef[] {
  const { repo, hub, visibleGroupIds, requireGroup, people, actorOf, ctxFor, groupData } = app;
  /** Quién recibe los cambios de un grupo en tiempo real. */
  const audienceOf = (groupId: Id) => people(groupId);
  /** Proyecto sobre el que actúa una acción (las de grupo, como estados o plantillas, no tienen). */
  const projectOf = (a: Action): Id | null => ('projectId' in a ? a.projectId : null);
  /** Quién puede ver un proyecto, entre las personas del grupo. */
  const viewersOf = async (groupId: Id, p: Workspace['projects'][number]) => {
    const admins = new Set(await repo.activeAdminIds());
    return new Set([...(await people(groupId))].filter((id) => canSeeProject(p, { id, isAdmin: admins.has(id) })));
  };
  return [
    [
      'GET',
      '/api/bootstrap',
      'user',
      async (r): Promise<Bootstrap> => {
        const me = r.user!;
        const visible = await visibleGroupIds(me);
        const groups = await Promise.all(visible.map((id) => groupData(id, me)));
        const known = new Set([me.id, ...(await repo.activeAdminIds()), ...groups.flatMap((g) => g.memberIds)]);
        const users = (await repo.users())
          .filter((u) => me.is_admin === 1 || known.has(u.id))
          .map((u) => ({ ...toUser(u), online: hub.streamCount(u.id) > 0 }));
        return {
          me: toSelf(me),
          users,
          groups,
          notifications: (await repo.notifications(me.id, 200)).filter((n) => visible.includes(n.groupId)),
          views: (await repo.views(me.id))
            .filter((v) => !v.filters.groupId || visible.includes(v.filters.groupId))
            .map((v) => ({ ...v, filters: normalizeFilters(v.filters, me.id) })),
          qaRepos: (await repo.qaRepos(visible)).map(toQaRepo),
        };
      },
    ],

    [
      'POST',
      '/api/notifications/read',
      'user',
      async (r) => {
        const body = await readJson(r);
        const ids = body.all === true ? null : Array.isArray(body.ids) ? body.ids.map((x) => parseId(x)) : [];
        await repo.markRead(r.user!.id, ids, Date.now());
        const seq = hub.send([r.user!.id], 'notifications');
        return { ok: true, seq };
      },
    ],

    [
      'POST',
      '/api/groups/:gid/actions',
      'user',
      async (r) => {
        const me = r.user!;
        const groupId = r.params.gid;
        await requireGroup(me, groupId);
        let action: Action = parseClientAction((await readJson(r)).action);
        const allowed = await people(groupId);

        // Nobody outside the group can be assigned or mentioned, and only this group's images can be attached.
        const assignee =
          action.type === 'project/update' || action.type === 'activity/update' || action.type === 'issue/update'
            ? action.patch.assigneeId
            : action.type === 'project/create' || action.type === 'issue/add'
              ? action.assigneeId
              : undefined;
        if (assignee && !allowed.has(assignee)) throw new HttpError(400, 'El responsable no pertenece a este grupo.');
        // Los miembros de un proyecto se eligen entre las personas del grupo.
        const members = action.type === 'project/create' ? action.memberIds : action.type === 'project/update' ? action.patch.memberIds : undefined;
        if (members?.some((id) => !allowed.has(id))) throw new HttpError(400, 'Un miembro del proyecto no pertenece a este grupo.');
        if (action.type === 'comment/add') action = { ...action, mentions: action.mentions.filter((id) => allowed.has(id)) };
        if (action.type === 'images/add') {
          const owners = await Promise.all(action.imageIds.map((id) => repo.imageGroup(id)));
          if (owners.some((g) => g !== groupId)) throw new HttpError(400, 'La imagen no pertenece a este grupo.');
        }
        const ctx = await ctxFor(me);
        const audience = await audienceOf(groupId);
        const finalAction = action;

        // Read → apply → save in a row for this group: a concurrent action waits instead of
        // working on a stale copy and overwriting the other one's change.
        return repo.withGroup(groupId, async () => {
          const before = await repo.workspace(groupId);
          // Un proyecto en el que no participas no existe para ti (404, como un grupo ajeno).
          const pid = projectOf(finalAction);
          const target = pid ? before.projects.find((p) => p.id === pid) : undefined;
          if (target && !canSeeProject(target, ctx.actor)) throw new HttpError(404, 'Proyecto no encontrado.');
          // Reglas de autoría (p. ej. eliminar un proyecto): se rechazan con 403 y el motivo.
          const missing = missingCapability(before, finalAction, ctx.actor);
          if (missing) throw new HttpError(403, `${explainCapability(missing)} No puedes hacerlo con tu cuenta.`);
          // Una actividad o issue solo se asigna a quien ve el proyecto.
          const taskAssignee =
            finalAction.type === 'activity/update' || finalAction.type === 'issue/update'
              ? finalAction.patch.assigneeId
              : finalAction.type === 'issue/add'
                ? finalAction.assigneeId
                : undefined;
          if (target && taskAssignee && !(await viewersOf(groupId, target)).has(taskAssignee))
            throw new HttpError(400, 'Esa persona no participa en el proyecto: pide a su lead que la añada como miembro.');
          const after = apply(before, finalAction, ctx);
          let seq: number | undefined;
          if (after !== before) {
            await repo.saveWorkspace(groupId, after, me.id);
            const now = Date.now();
            // Nadie recibe avisos de un proyecto que no ve (p. ej. mencionado sin ser miembro).
            const project = pid ? after.projects.find((p) => p.id === pid) : undefined;
            const drafts = notificationsFor(before, after, finalAction, actorOf(me), project ? await viewersOf(groupId, project) : allowed);
            for (const d of drafts) await repo.insertNotification({ id: randomUUID(), groupId, actorName: me.name, now, ...d });
            hub.send(
              drafts.map((d) => d.userId),
              'notifications',
            );
            seq = hub.send(audience, 'group', { groupId });
          }
          return { workspace: visibleWorkspace(after, ctx.actor!), changed: after !== before, seq };
        });
      },
    ],

    [
      'POST',
      '/api/groups/:gid/import',
      'user',
      async (r) => {
        const me = r.user!;
        const groupId = r.params.gid;
        await requireGroup(me, groupId);
        const body = await readJson(r, IMPORT_LIMIT);
        const source = parseName(body.source ?? 'archivo', 'origen');
        const allowed = await people(groupId);
        const ctx = await ctxFor(me);
        const audience = await audienceOf(groupId);
        return repo.withGroup(groupId, async () => {
          const before = await repo.workspace(groupId);
          const now = Date.now();
          let plan: ReturnType<typeof planImport>;
          try {
            plan = planImport(body.file, before, randomUUID, now, allowed);
          } catch (e) {
            if (e instanceof ImportError) throw new HttpError(400, e.message);
            throw e;
          }
          const stored = new Set<Id>();
          for (const img of plan.images) {
            const m = /^data:([a-z/+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(img.dataUrl);
            if (!m || !IMAGE_TYPES.has(m[1])) continue;
            const data = Buffer.from(m[2], 'base64');
            if (!data.length || data.length > IMAGE_LIMIT || sniffImage(data) !== m[1]) continue;
            await repo.insertImage({ id: img.id, groupId, name: img.name, type: m[1], data, createdBy: me.id, now });
            stored.add(img.id);
          }
          const after = apply(
            before,
            {
              type: 'workspace/merge',
              states: plan.newStates,
              labels: plan.newLabels,
              templates: plan.newTemplates,
              projects: stripImages(plan.projects, stored),
              history: plan.history,
              source,
            },
            ctx,
          );
          await repo.saveWorkspace(groupId, after, r.user!.id);
          hub.send(audience, 'group', { groupId });
          return { workspace: visibleWorkspace(after, ctx.actor!), imported: plan.projects.length, images: stored.size };
        });
      },
    ],
  ];
}
