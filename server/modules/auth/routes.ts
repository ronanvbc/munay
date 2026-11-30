import { normalizeFilters } from '../../../shared/filters';
import { parseName, parseViews } from '../../../shared/validate';
import { toUser } from '../../data/repo';
import { HttpError } from '../../http/errors';
import { cookies, readJson, type RouteDef } from '../../http/request';
import { hashPassword, hashToken, passwordProblem, timingDummyHash, verifyPassword } from '../../security/auth';
import { USERNAME, type AppContext } from '../context';
import { COOKIE } from './session';
import { AlreadyInstalled, installFirstAdmin } from './setup';

/** Sesión, instalación inicial y perfil propio. */
export function authRoutes(app: AppContext): RouteDef[] {
  const { repo, hub, limiter, audit, startSession } = app;
  return [
    ['GET', '/api/session', 'public', async (r) => ({ user: r.user ? toUser(r.user) : null, needsSetup: (await repo.countUsers()) === 0 })],

    [
      'POST',
      '/api/setup',
      'public',
      async (r) => {
        const body = await readJson(r);
        if ((await repo.countUsers()) > 0) throw new HttpError(409, 'Munay ya está configurado.');
        const username = parseName(body.username, 'usuario').trim();
        const name = parseName(body.name, 'nombre').trim();
        if (!USERNAME.test(username)) throw new HttpError(400, 'Usuario: 3-32 letras, números, punto, guion o guion bajo.');
        const problem = passwordProblem(body.password);
        if (problem || !name) throw new HttpError(400, problem ?? 'Indica tu nombre.');
        const passwordHash = await hashPassword(String(body.password));
        try {
          const user = await installFirstAdmin(app, { username, name, passwordHash }, 'desde la web');
          await startSession(r, user.id);
          return { user: toUser(user) };
        } catch (e) {
          if (e instanceof AlreadyInstalled) throw new HttpError(409, e.message);
          throw e;
        }
      },
    ],

    [
      'POST',
      '/api/login',
      'public',
      async (r) => {
        const body = await readJson(r);
        const username = parseName(body.username, 'usuario').trim();
        const key = `${username.toLowerCase()}|${r.ip}`;
        const now = Date.now();
        const wait = limiter.blockedFor(key, now, r.ip);
        if (wait) throw new HttpError(429, `Demasiados intentos. Espera ${wait} s.`);
        const user = await repo.userByUsername(username);
        // Same work whether the user exists or not, so response time does not reveal accounts.
        const ok = await verifyPassword(String(body.password ?? ''), user?.password_hash ?? (await timingDummyHash()));
        if (!user || !ok) {
          if (limiter.fail(key, now, r.ip))
            await audit(null, 'Acceso bloqueado', `Demasiados intentos para @${username.slice(0, 32)} desde ${r.ip || 'desconocida'}`);
          throw new HttpError(401, 'Usuario o contraseña incorrectos.');
        }
        if (user.active !== 1) throw new HttpError(403, 'Esta cuenta está desactivada.');
        limiter.succeed(key);
        await startSession(r, user.id);
        await audit(user, 'Inicio de sesión', `@${user.username}`);
        return { user: toUser(user) };
      },
    ],

    [
      'POST',
      '/api/logout',
      'public',
      async (r) => {
        const token = cookies(r.req)[COOKIE];
        if (token) await repo.deleteSession(hashToken(token));
        r.res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
        return { ok: true };
      },
    ],

    [
      'PATCH',
      '/api/me',
      'user',
      async (r) => {
        const me = r.user!;
        const body = await readJson(r);
        const changes: string[] = [];
        if (body.name !== undefined) {
          const name = parseName(body.name, 'nombre').trim();
          if (!name) throw new HttpError(400, 'Indica tu nombre.');
          await repo.updateUser(me.id, { name });
          changes.push(`nombre → ${name}`);
        }
        if (body.newPassword !== undefined) {
          if (!(await verifyPassword(String(body.currentPassword ?? ''), me.password_hash))) throw new HttpError(400, 'La contraseña actual no es correcta.');
          const problem = passwordProblem(body.newPassword);
          if (problem) throw new HttpError(400, problem);
          await repo.updateUser(me.id, { passwordHash: await hashPassword(String(body.newPassword)) });
          // Whoever had the old password loses access everywhere except on this device.
          const current = cookies(r.req)[COOKIE];
          if (current) await repo.deleteOtherSessionsOf(me.id, hashToken(current));
          changes.push('contraseña cambiada (otras sesiones cerradas)');
        }
        if (changes.length) {
          await audit(me, 'Perfil actualizado', changes.join(', '));
          hub.sendAll('directory');
        }
        return { user: toUser((await repo.user(me.id))!) };
      },
    ],

    [
      'PUT',
      '/api/me/views',
      'user',
      async (r) => {
        const views = parseViews((await readJson(r)).views).map((v) => ({ ...v, filters: normalizeFilters(v.filters) }));
        await repo.setViews(r.user!.id, views);
        const seq = hub.send([r.user!.id], 'views');
        return { views, seq };
      },
    ],
  ];
}
