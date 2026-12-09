import { randomUUID } from 'node:crypto';
import { KEY_PATTERN } from '../../../shared/routes';
import type { AdminOverview } from '../../../shared/types';
import { parseColor, parseName } from '../../../shared/validate';
import { toUser } from '../../data/repo';
import { HttpError } from '../../http/errors';
import { readJson, type RouteDef } from '../../http/request';
import { hashPassword, passwordProblem } from '../../security/auth';
import { USERNAME, type AppContext } from '../context';

/** Administración: usuarios, grupos y auditoría. Todas las rutas exigen ser administrador. */
export function adminRoutes(app: AppContext): RouteDef[] {
  const { repo, hub, audit, groupNames, existingGroups, createGroup } = app;
  return [
    [
      'GET',
      '/api/admin/overview',
      'admin',
      async (): Promise<AdminOverview> => ({
        users: await Promise.all((await repo.users()).map(async (u) => ({ ...toUser(u), groupIds: await repo.groupIdsOf(u.id), createdAt: u.created_at }))),
        groups: await Promise.all(
          (await repo.groups()).map(async (g) => ({
            id: g.id,
            key: g.group_key ?? '',
            name: g.name,
            color: g.color,
            memberIds: await repo.members(g.id),
            projectCount: (await repo.workspace(g.id)).projects.length,
          })),
        ),
        audit: await repo.audit(300),
      }),
    ],

    [
      'POST',
      '/api/admin/users',
      'admin',
      async (r) => {
        const body = await readJson(r);
        const username = parseName(body.username, 'usuario').trim();
        const name = parseName(body.name, 'nombre').trim();
        if (!USERNAME.test(username)) throw new HttpError(400, 'Usuario: 3-32 letras, números, punto, guion o guion bajo.');
        if (!name) throw new HttpError(400, 'Indica el nombre.');
        if (await repo.userByUsername(username)) throw new HttpError(409, 'Ese nombre de usuario ya existe.');
        const problem = passwordProblem(body.password);
        if (problem) throw new HttpError(400, problem.message, problem.code);
        const groupIds = await existingGroups(Array.isArray(body.groupIds) ? body.groupIds : []);
        const isAdmin = body.isAdmin === true;
        const id = randomUUID();
        const passwordHash = await hashPassword(String(body.password));
        // Re-check after the slow hash: the UNIQUE constraint would otherwise surface as a 500.
        if (await repo.userByUsername(username)) throw new HttpError(409, 'Ese nombre de usuario ya existe.');
        await repo.insertUser({ id, username, name, passwordHash, isAdmin, now: Date.now() });
        await repo.setMemberships(id, groupIds);
        await audit(r.user, 'Usuario creado', `${name} (@${username})${isAdmin ? ' · administrador' : ''} · grupos: ${await groupNames(groupIds)}`);
        hub.sendAll('directory');
        return { id };
      },
    ],

    [
      'PATCH',
      '/api/admin/users/:id',
      'admin',
      async (r) => {
        const me = r.user!;
        const target = await repo.user(r.params.id);
        if (!target) throw new HttpError(404, 'Usuario no encontrado.');
        const body = await readJson(r);
        const changes: string[] = [];
        const self = target.id === me.id;

        if ((body.isAdmin === false || body.active === false) && target.is_admin === 1) {
          if (self) throw new HttpError(400, 'No puedes quitarte el rol de administrador ni desactivarte a ti mismo.');
          if ((await repo.activeAdminIds()).filter((id) => id !== target.id).length === 0)
            throw new HttpError(400, 'Debe quedar al menos un administrador activo.');
        }
        if (body.name !== undefined) {
          const name = parseName(body.name, 'nombre').trim();
          if (name && name !== target.name) {
            await repo.updateUser(target.id, { name });
            changes.push(`nombre → ${name}`);
          }
        }
        if (typeof body.isAdmin === 'boolean' && body.isAdmin !== (target.is_admin === 1)) {
          await repo.updateUser(target.id, { isAdmin: body.isAdmin });
          changes.push(body.isAdmin ? 'ahora es administrador' : 'ya no es administrador');
        }
        if (typeof body.active === 'boolean' && body.active !== (target.active === 1)) {
          if (self) throw new HttpError(400, 'No puedes desactivarte a ti mismo.');
          await repo.updateUser(target.id, { active: body.active });
          if (!body.active) {
            await repo.deleteSessionsOf(target.id);
            hub.disconnect(target.id);
          }
          changes.push(body.active ? 'reactivado' : 'desactivado');
        }
        if (body.password !== undefined) {
          const problem = passwordProblem(body.password);
          if (problem) throw new HttpError(400, problem.message, problem.code);
          await repo.updateUser(target.id, { passwordHash: await hashPassword(String(body.password)) });
          if (!self) {
            await repo.deleteSessionsOf(target.id);
            hub.disconnect(target.id);
          }
          changes.push('contraseña restablecida');
        }
        if (Array.isArray(body.groupIds)) {
          const groupIds = await existingGroups(body.groupIds);
          const before = (await repo.groupIdsOf(target.id)).sort().join();
          if ([...groupIds].sort().join() !== before) {
            await repo.setMemberships(target.id, groupIds);
            changes.push(`grupos → ${await groupNames(groupIds)}`);
          }
        }
        if (changes.length) {
          await audit(me, 'Usuario editado', `${target.name} (@${target.username}): ${changes.join(', ')}`);
          hub.sendAll('directory');
        }
        return { ok: true };
      },
    ],

    [
      'POST',
      '/api/admin/groups',
      'admin',
      async (r) => {
        const body = await readJson(r);
        const name = parseName(body.name, 'nombre').trim();
        if (!name) throw new HttpError(400, 'Indica el nombre del grupo.');
        const color = parseColor(body.color ?? '#5b5bd6');
        const id = randomUUID();
        await createGroup(id, name, color, Date.now());
        await audit(r.user, 'Grupo creado', `«${name}»`);
        hub.sendAll('directory');
        return { id };
      },
    ],

    [
      'PATCH',
      '/api/admin/groups/:id',
      'admin',
      async (r) => {
        const g = await repo.group(r.params.id);
        if (!g) throw new HttpError(404, 'Grupo no encontrado.');
        const body = await readJson(r);
        const name = body.name === undefined ? undefined : parseName(body.name, 'nombre').trim() || undefined;
        let key: string | undefined;
        if (body.key !== undefined) {
          key = String(body.key).trim().toUpperCase();
          if (!KEY_PATTERN.test(key)) throw new HttpError(400, 'Clave: de 2 a 6 letras o números, empezando por letra (p. ej. GEN).');
          const owner = await repo.groupByKey(key);
          if (owner && owner.id !== g.id) throw new HttpError(409, `La clave ${key} ya la usa «${owner.name}».`);
          if (key === g.group_key) key = undefined;
          else await repo.setGroupKey(g.id, key);
        }
        const color = body.color === undefined ? undefined : parseColor(body.color);
        await repo.updateGroup(g.id, { name, color });
        const changes = [
          name && name !== g.name ? `«${g.name}» → «${name}»` : null,
          color && color !== g.color ? 'color' : null,
          key ? `clave ${g.group_key ?? '—'} → ${key} (los enlaces antiguos con la clave anterior dejan de funcionar)` : null,
        ].filter(Boolean);
        if (changes.length) await audit(r.user, 'Grupo editado', `«${g.name}»: ${changes.join(', ')}`);
        hub.sendAll('directory');
        return { ok: true };
      },
    ],

    [
      'DELETE',
      '/api/admin/groups/:id',
      'admin',
      async (r) => {
        const g = await repo.group(r.params.id);
        if (!g) throw new HttpError(404, 'Grupo no encontrado.');
        await repo.withGroup(g.id, async () => {
          if ((await repo.workspace(g.id)).projects.length)
            throw new HttpError(409, 'El grupo tiene proyectos. Expórtalos o elimínalos antes de borrar el grupo.');
          await repo.deleteGroup(g.id);
        });
        await audit(r.user, 'Grupo eliminado', `«${g.name}»`);
        hub.sendAll('directory');
        return { ok: true };
      },
    ],
  ];
}
