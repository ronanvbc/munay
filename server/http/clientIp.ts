import type { IncomingMessage } from 'node:http';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * Dirección de quien hace la petición.
 *
 * Detrás de un proxy inverso (Caddy, nginx) todas las peticiones llegan desde 127.0.0.1, y el
 * bloqueo de intentos de inicio de sesión trataría a todo el mundo como una sola persona: 30 fallos
 * de cualquiera bloquearían a todos. Con `trustProxy`, si la conexión viene del propio equipo se usa
 * la dirección que el proxy anotó al final de `X-Forwarded-For`.
 *
 * Solo se cree a la cabecera cuando la conexión es local: desde internet cualquiera puede enviarla,
 * así que una petición directa no puede hacerse pasar por otra dirección. Se toma el ÚLTIMO valor
 * (el que añadió nuestro proxy), nunca el primero, que lo controla el cliente.
 */
export function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  const socket = req.socket.remoteAddress ?? '';
  if (!trustProxy || !LOOPBACK.has(socket)) return socket;
  const header = req.headers['x-forwarded-for'];
  const value = Array.isArray(header) ? header.join(',') : header;
  const last = value
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .at(-1);
  return last && last.length <= 64 && /^[0-9a-fA-F:.]+$/.test(last) ? last : socket;
}
