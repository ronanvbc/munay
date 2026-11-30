import { randomUUID } from 'node:crypto';
import { createWorkspace, type Actor, type Ctx } from '../../shared/logic';
import { visibleWorkspace } from '../../shared/projectAccess';
import { groupKeyFrom } from '../../shared/routes';
import type { GroupData, Id } from '../../shared/types';
import { parseId } from '../../shared/validate';
import type { Repo, UserRow } from '../data/repo';
import { HttpError } from '../http/errors';
import type { Req } from '../http/request';
import type { AppOptions } from '../options';
import { hashToken, LoginLimiter, newToken } from '../security/auth';
import { COOKIE, SESSION_DAYS } from './auth/session';
import { EventHub } from './events/hub';

export const USERNAME = /^[a-zA-Z0-9._-]{3,32}$/;

/**
 * Lo que comparten los módulos de la API: el acceso a datos, los eventos en tiempo real y las
 * reglas transversales (qué grupos ve alguien, a quién se puede asignar, auditoría, sesión).
 * Cada módulo recibe este objeto y declara sus rutas; ninguno importa a otro módulo de rutas.
 */
export interface AppContext {
  opts: AppOptions;
  repo: Repo;
  hub: EventHub;
  /** Intentos fallidos de inicio de sesión (bloqueos temporales). */
  limiter: LoginLimiter;
  visibleGroupIds(u: UserRow): Promise<Id[]>;
  /** Un grupo que no puede ver se informa como inexistente (404), para no revelar que existe. */
  requireGroup(u: UserRow, groupId: string): Promise<void>;
  /** A quién se puede asignar, mencionar o avisar en un grupo: sus miembros activos y los administradores. */
  people(groupId: Id): Promise<Set<Id>>;
  actorOf(u: UserRow): Actor;
  /** Contexto para `apply()` (síncrona): los nombres se cargan antes. */
  ctxFor(u: UserRow): Promise<Ctx>;
  audit(actor: UserRow | null, action: string, detail: string): Promise<unknown>;
  groupNames(ids: Id[]): Promise<string>;
  /** Ids válidos de grupos que existen; el resto se descarta. */
  existingGroups(raw: unknown[]): Promise<Id[]>;
  startSession(r: Req, userId: Id): Promise<void>;
  /** Datos de un grupo tal como los ve `viewer` (sin los proyectos en los que no participa). */
  groupData(groupId: Id, viewer: UserRow): Promise<GroupData>;
  /** Crea un grupo con su clave única (GEN, QA…). */
  createGroup(id: Id, name: string, color: string, now: number): Promise<void>;
}

/** Grupos creados antes de existir las claves (V004): se les asigna una a partir del nombre. */
export async function assignMissingGroupKeys(repo: Repo) {
  const groups = await repo.groups();
  const taken = groups.flatMap((g) => (g.group_key ? [g.group_key] : []));
  for (const g of groups.filter((x) => !x.group_key)) {
    const key = groupKeyFrom(g.name, taken);
    await repo.setGroupKey(g.id, key);
    taken.push(key);
  }
}

export function createContext(opts: AppOptions, repo: Repo): AppContext {
  const hub = new EventHub();
  // Presencia: el directorio de miembros muestra quién está «En línea».
  hub.onPresence = () => hub.sendAll('directory');

  const visibleGroupIds = async (u: UserRow): Promise<Id[]> => (u.is_admin ? (await repo.groups()).map((g) => g.id) : await repo.groupIdsOf(u.id));
  const actorOf = (u: UserRow): Actor => ({ id: u.id, name: u.name, isAdmin: u.is_admin === 1 });

  return {
    opts,
    repo,
    hub,
    limiter: new LoginLimiter(),
    visibleGroupIds,
    async requireGroup(u, groupId) {
      if (!(await repo.group(groupId)) || !(await visibleGroupIds(u)).includes(groupId)) throw new HttpError(404, 'Grupo no encontrado.');
    },
    people: async (groupId) => new Set([...(await repo.members(groupId)), ...(await repo.activeAdminIds())]),
    actorOf,
    async ctxFor(u) {
      const names = new Map((await repo.users()).map((x) => [x.id, x.name]));
      return { now: Date.now(), id: randomUUID, actor: actorOf(u), userName: (id) => names.get(id) ?? 'Desconocido' };
    },
    audit: (actor, action, detail) => repo.insertAudit(randomUUID(), Date.now(), actor?.name ?? null, action, detail, actor?.id ?? null),
    groupNames: async (ids) => (await Promise.all(ids.map(async (id) => (await repo.group(id))?.name ?? id))).join(', ') || 'ninguno',
    async existingGroups(raw) {
      const ids = raw.map((x) => parseId(x));
      const found = await Promise.all(ids.map((id) => repo.group(id)));
      return ids.filter((_, i) => found[i]);
    },
    async startSession(r, userId) {
      const token = newToken();
      const maxAge = SESSION_DAYS * 86400;
      await repo.insertSession(hashToken(token), userId, Date.now() + maxAge * 1000);
      const secure = opts.secureCookies ? '; Secure' : '';
      r.res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`);
    },
    async groupData(groupId, viewer) {
      const g = (await repo.group(groupId))!;
      const workspace = visibleWorkspace(await repo.workspace(g.id), actorOf(viewer));
      return { id: g.id, key: g.group_key ?? '', name: g.name, color: g.color, memberIds: await repo.members(g.id), workspace };
    },
    createGroup(id, name, color, now) {
      // En fila: dos grupos creados a la vez con el mismo nombre no pueden llevarse la misma clave.
      return repo.withGroup('__group_keys__', async () => {
        const key = groupKeyFrom(
          name,
          (await repo.groups()).flatMap((g) => (g.group_key ? [g.group_key] : [])),
        );
        await repo.insertGroup({ id, name, color, workspace: createWorkspace({ id: randomUUID }), now });
        await repo.setGroupKey(id, key);
      });
    },
  };
}
