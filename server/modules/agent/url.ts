import { AGENT_LIMITS } from '../../../shared/agent';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** La dirección es este mismo equipo: lo que se envía no sale de él. */
const isLoopback = (url: URL) => LOOPBACK.has(url.hostname.toLowerCase()) || url.hostname.endsWith('.localhost');

/** «http://localhost:11434/v1/» → «http://localhost:11434/v1». */
export const normalizeAgentUrl = (raw: string) => raw.trim().replace(/\/+$/, '');

/**
 * Qué le falta a una dirección para usarse (null si sirve):
 * - invalid: no es http(s), lleva usuario/contraseña o parámetros (?…), o es demasiado larga.
 * - insecure: con clave de API la conexión debe ir cifrada (https), salvo a este mismo equipo.
 */
export function agentUrlProblem(raw: string, withKey: boolean): 'invalid' | 'insecure' | null {
  const value = normalizeAgentUrl(raw);
  if (!value || value.length > AGENT_LIMITS.urlChars) return 'invalid';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'invalid';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'invalid';
  if (url.username || url.password || url.search || url.hash) return 'invalid';
  if (withKey && url.protocol === 'http:' && !isLoopback(url)) return 'insecure';
  return null;
}
