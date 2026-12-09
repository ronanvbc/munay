import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { can } from '../../shared/permissions';
import { ValidationError } from '../../shared/validate';
import type { UserRow } from '../data/repo';
import { clientIp } from './clientIp';
import { HttpError } from './errors';
import { HANDLED, type RouteDef } from './request';
import { serveStatic } from './static';

interface Options {
  routes: RouteDef[];
  /** Web compilada a servir fuera de `/api/` (producción); null en desarrollo. */
  staticRoot: string | null;
  /** Usuario de la sesión de la petición, o null. */
  authenticate: (req: IncomingMessage) => Promise<UserRow | null>;
  /** Detrás de un proxy inverso local: la dirección del cliente sale de X-Forwarded-For (ver clientIp). */
  trustProxy?: boolean;
}

/**
 * Servidor HTTP: cabeceras de seguridad, archivos estáticos, protección CSRF, enrutado,
 * autenticación y control de acceso por ruta, y traducción de errores a respuestas JSON.
 * No sabe nada del negocio: las rutas llegan de los módulos.
 */
export function createHttpServer(o: Options) {
  const routes = o.routes.map(([method, pattern, access, handler]) => {
    const names: string[] = [];
    const regex = new RegExp(
      `^${pattern.replace(/:(\w+)/g, (_, n: string) => {
        names.push(n);
        return '([^/]+)';
      })}$`,
    );
    return { method, regex, names, access, handler };
  });

  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    const url = new URL(req.url ?? '/', 'http://localhost');
    const method = req.method ?? 'GET';

    if (!url.pathname.startsWith('/api/')) {
      if ((method === 'GET' || method === 'HEAD') && (await serveStatic(o.staticRoot, url.pathname, res))) return;
      throw new HttpError(404, 'No encontrado.', 'http.notFound');
    }
    // Cross-site forms cannot set custom headers, so this blocks CSRF on every write.
    if (method !== 'GET' && req.headers['x-munay'] !== '1') throw new HttpError(403, 'Petición no permitida.', 'http.forbidden');

    const route = routes.find((r) => r.method === method && r.regex.test(url.pathname));
    if (!route) throw new HttpError(404, 'No encontrado.', 'http.notFound');
    const match = route.regex.exec(url.pathname)!;
    const params = Object.fromEntries(route.names.map((n, i) => [n, decodeURIComponent(match[i + 1])]));

    const user = await o.authenticate(req);
    if (route.access !== 'public' && !user) throw new HttpError(401, 'Inicia sesión para continuar.', 'http.unauthorized');
    if (route.access === 'admin' && !can(user ? { id: user.id, isAdmin: user.is_admin === 1 } : null, 'admin.console'))
      throw new HttpError(403, 'Solo para administradores.', 'http.adminOnly');

    const result = await route.handler({ req, res, params, user, ip: clientIp(req, o.trustProxy ?? false) });
    if (result === HANDLED) return;
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(result));
  }

  /** `{ error, code?, params? }`: la web traduce `code`; `error` es el texto para quien use la API. */
  const errorBody = (e: unknown, status: number) =>
    status === 500
      ? { error: 'Error interno del servidor.', code: 'http.internal' }
      : e instanceof HttpError && e.code
        ? { error: e.message, code: e.code, ...(e.params ? { params: e.params } : {}) }
        : { error: (e as Error).message };

  return createServer((req, res) => {
    handle(req, res).catch((e: unknown) => {
      const status = e instanceof HttpError ? e.status : e instanceof ValidationError ? 400 : 500;
      if (status === 500) console.error(e);
      if (res.headersSent) {
        res.end();
        return;
      }
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(errorBody(e, status)));
    });
  });
}
