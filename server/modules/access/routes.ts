import { randomUUID } from 'node:crypto';
import type { NotificationMessage } from '../../../shared/notify';
import { canSeeProject } from '../../../shared/projectAccess';
import { parsePath, shortId } from '../../../shared/routes';
import type { Id, Project } from '../../../shared/types';
import type { Repo } from '../../data/repo';
import { HttpError } from '../../http/errors';
import { readJson, type RouteDef } from '../../http/request';
import type { AppContext } from '../context';

/** Como mucho 5 solicitudes de acceso cada 10 minutos por persona, y la misma dirección una vez por hora. */
class AccessRequestLimiter {
  private sent = new Map<Id, { at: number; path: string }[]>();
  allow(userId: Id, path: string, now: number): boolean {
    const recent = (this.sent.get(userId) ?? []).filter((x) => now - x.at < 3_600_000);
    if (recent.some((x) => x.path === path) || recent.filter((x) => now - x.at < 600_000).length >= 5) return false;
    recent.push({ at: now, path });
    this.sent.set(userId, recent);
    return true;
  }
}

/** A qué se pide acceso, con los datos que necesita el aviso (la web lo redacta en cada idioma). */
type AccessSubject =
  Extract<NotificationMessage, { code: `access${string}` }> extends infer M ? (M extends unknown ? Omit<M, 'who' | 'username' | 'note'> : never) : never;

/**
 * Grupo de una dirección de Munay y a qué se refiere, buscando en TODOS los grupos (solo uso
 * interno). `label` es la descripción en español para la auditoría; `subject`, los datos del aviso.
 */
async function resolveAccessTarget(repo: Repo, path: string): Promise<{ groupId: Id; label: string; subject: AccessSubject; project?: Project } | null> {
  const route = parsePath(path);
  const groups = await repo.groups();
  const byKey = (key: string) => groups.find((g) => g.group_key === key.toUpperCase() || g.id === key);
  if (route.page === 'grupo') {
    const g = byKey(route.key);
    return g ? { groupId: g.id, label: `el grupo «${g.name}»`, subject: { code: 'accessGroup', group: g.name } } : null;
  }
  if (route.page === 'issue') {
    const g = byKey(route.key);
    if (!g) return null;
    for (const p of (await repo.workspace(g.id)).projects) {
      const issue = p.issues.find((i) => i.number === route.number);
      if (issue) {
        const key = `${g.group_key}-${issue.number}`;
        return {
          groupId: g.id,
          project: p,
          label: `la issue ${key} «${issue.title}» (grupo «${g.name}»)`,
          subject: { code: 'accessIssue', key, issue: issue.title, group: g.name },
        };
      }
    }
    return null;
  }
  if (route.page === 'proyecto' || route.page === 'issue-id') {
    for (const g of groups) {
      const ws = await repo.workspace(g.id);
      for (const p of ws.projects) {
        if (route.page === 'proyecto' && shortId(p.id) === route.short)
          return {
            groupId: g.id,
            project: p,
            label: `el proyecto «${p.name}» (grupo «${g.name}»)`,
            subject: { code: 'accessProject', project: p.name, group: g.name },
          };
        if (route.page === 'issue-id' && p.issues.some((i) => i.id === route.id))
          return {
            groupId: g.id,
            project: p,
            label: `una issue del proyecto «${p.name}» (grupo «${g.name}»)`,
            subject: { code: 'accessProjectIssue', project: p.name, group: g.name },
          };
      }
    }
  }
  return null;
}

/** «Solicitar acceso» desde la pantalla «No tienes acceso». */
export function accessRoutes({ repo, hub, visibleGroupIds, audit }: AppContext): RouteDef[] {
  const accessLimiter = new AccessRequestLimiter();
  return [
    [
      'POST',
      '/api/access-requests',
      'user',
      async (r) => {
        const me = r.user!;
        const body = await readJson(r);
        const path = typeof body.path === 'string' ? body.path.slice(0, 300) : '';
        const message = typeof body.message === 'string' ? body.message.trim().slice(0, 500) : '';
        const now = Date.now();
        // Límite por persona: evita usar las solicitudes para inundar a los administradores.
        if (!accessLimiter.allow(me.id, path, now)) throw new HttpError(429, 'Ya enviaste esta solicitud hace poco. Espera la respuesta de un administrador.');

        // La respuesta es siempre la misma, exista o no lo pedido: así no sirve para averiguar qué hay.
        const target = await resolveAccessTarget(repo, path);
        const inGroup = target !== null && (await visibleGroupIds(me)).includes(target.groupId);
        // También dentro de tu grupo: un proyecto del que no eres lead ni miembro no lo ves.
        const hiddenProject = inGroup && target.project !== undefined && !canSeeProject(target.project, { id: me.id, isAdmin: me.is_admin === 1 });
        if (target && (!inGroup || hiddenProject)) {
          // Lo deciden los administradores y, si es un proyecto de tu grupo, también su lead.
          const lead = hiddenProject ? (target.project?.assigneeId ?? null) : null;
          const admins = [...new Set([...(await repo.activeAdminIds()), ...(lead ? [lead] : [])])].filter((id) => id !== me.id);
          const notice: NotificationMessage = { ...target.subject, who: me.name, username: me.username, note: message || null };
          for (const userId of admins)
            await repo.insertNotification({
              id: randomUUID(),
              userId,
              groupId: target.groupId,
              projectId: null,
              kind: 'acceso',
              message: notice,
              actorName: me.name,
              now,
            });
          hub.send(admins, 'notifications');
          await audit(me, 'Solicitud de acceso', `${target.label}${message ? ` · «${message}»` : ''}`);
        }
        return { ok: true };
      },
    ],
  ];
}
