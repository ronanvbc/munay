import type { IncomingMessage, ServerResponse } from 'node:http';
import { parseObject, ValidationError } from '../../shared/validate';
import type { UserRow } from '../data/repo';
import { HttpError } from './errors';

/** Petición ya enrutada: parámetros de la ruta y usuario de la sesión (o null). */
export interface Req {
  req: IncomingMessage;
  res: ServerResponse;
  params: Record<string, string>;
  user: UserRow | null;
  ip: string;
}

/** Lo devuelven los manejadores que ya escribieron la respuesta (imágenes, archivos, eventos). */
export const HANDLED = Symbol('handled');
type Handler = (r: Req) => Promise<unknown> | unknown;
/** public: sin sesión · user: con sesión · admin: administradores. */
type Access = 'public' | 'user' | 'admin';
/** Una ruta de la API: método, patrón (`/api/groups/:gid/actions`), acceso y manejador. */
export type RouteDef = [method: string, pattern: string, access: Access, handler: Handler];

const JSON_LIMIT = 1024 * 1024;

export function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, 'El contenido es demasiado grande.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolveBody(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export async function readJson(r: Req, limit = JSON_LIMIT): Promise<Record<string, unknown>> {
  if (!String(r.req.headers['content-type'] ?? '').startsWith('application/json')) throw new HttpError(415, 'Se esperaba JSON.');
  const raw = await readBody(r.req, limit);
  try {
    return parseObject(JSON.parse(raw.toString('utf8')), 'cuerpo');
  } catch (e) {
    if (e instanceof ValidationError) throw e;
    throw new HttpError(400, 'JSON inválido.');
  }
}

export function cookies(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
