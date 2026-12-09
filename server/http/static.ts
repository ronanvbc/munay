import { readFile, stat } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const STATIC_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

const APP_CSP =
  "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' http://127.0.0.1:* http://localhost:*; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

/**
 * Sirve la web compilada (`dist/`). Cualquier ruta que no sea un archivo devuelve `index.html`
 * (el enrutador del cliente decide). Nunca sale de la carpeta indicada.
 */
export async function serveStatic(staticRoot: string | null, pathname: string, res: ServerResponse): Promise<boolean> {
  if (!staticRoot) return false;
  const root = resolve(staticRoot);
  let file = resolve(join(root, decodeURIComponent(pathname)));
  if (!file.startsWith(root + sep) && file !== root) return false;
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) file = join(root, 'index.html');
  const type = STATIC_TYPES[extname(file)] ?? 'application/octet-stream';
  const headers: Record<string, string> = { 'Content-Type': type };
  if (type.startsWith('text/html')) headers['Content-Security-Policy'] = APP_CSP;
  else if (file.includes(`${sep}assets${sep}`)) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  res.writeHead(200, headers);
  res.end(await readFile(file));
  return true;
}
