import { resolve } from 'node:path';
import { Repo } from './data/repo';
import { updateSchema } from './data/schema';
import { cookies, type RouteDef } from './http/request';
import { createHttpServer } from './http/router';
import { accessRoutes } from './modules/access/routes';
import { adminRoutes } from './modules/admin/routes';
import { agentRoutes } from './modules/agent/routes';
import { authRoutes } from './modules/auth/routes';
import { COOKIE } from './modules/auth/session';
import { assignMissingGroupKeys, createContext } from './modules/context';
import { eventRoutes } from './modules/events/routes';
import { fileRoutes } from './modules/files/routes';
import { groupRoutes } from './modules/groups/routes';
import { qaRoutes } from './modules/qa/routes';
import { createMaintenance } from './modules/maintenance';
import type { AppOptions } from './options';
import { hashToken } from './security/auth';

export type { AppOptions } from './options';

/**
 * Une las piezas del servidor: esquema de la base, acceso a datos, módulos de la API
 * (`modules/*`) y servidor HTTP (`http/*`). La lógica de cada área vive en su módulo.
 */
export async function createApp(opts: AppOptions) {
  if (opts.migrate !== false) await updateSchema(opts.migrateDb ?? opts.db, { log: opts.log });
  const repo = await Repo.open(opts.db);
  await assignMissingGroupKeys(repo);
  const app = createContext(opts, repo);

  const maintenance = createMaintenance(app);
  const maintenanceMs = opts.maintenanceMs ?? 6 * 3600_000;
  await maintenance().catch((e: unknown) => console.error('Mantenimiento inicial fallido', e));
  const maintenanceTimer =
    maintenanceMs > 0 ? setInterval(() => void maintenance().catch((e: unknown) => console.error('Mantenimiento fallido', e)), maintenanceMs) : undefined;
  maintenanceTimer?.unref();

  const routes: RouteDef[] = [
    ...authRoutes(app),
    ...eventRoutes(app),
    ...groupRoutes(app),
    ...fileRoutes(app),
    ...accessRoutes(app),
    ...adminRoutes(app),
    ...agentRoutes(app),
    ...qaRoutes(app),
  ];

  const server = createHttpServer({
    routes,
    staticRoot: opts.staticDir ? resolve(opts.staticDir) : null,
    trustProxy: opts.trustProxy,
    async authenticate(req) {
      const token = cookies(req)[COOKIE];
      return token ? ((await repo.sessionUser(hashToken(token), Date.now())) ?? null) : null;
    },
  });

  return {
    server,
    /** Exposed for tests and for an admin-triggered cleanup. */
    maintenance,
    async close() {
      if (maintenanceTimer) clearInterval(maintenanceTimer);
      app.hub.closeAll();
      const closed = new Promise<void>((done) => server.close(() => done()));
      server.closeAllConnections();
      await closed;
      await repo.close();
    },
  };
}
