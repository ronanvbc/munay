import {
  parseQaCatalog,
  parseQaLocalConfig,
  parseQaRunLog,
  QA_AGENT_DEFAULT_PORT,
  QA_AGENT_ERRORS,
  type QaAgentErrorCode,
  type QaAgentStatus,
  type QaCatalog,
  type QaLocalConfig,
  type QaRunLog,
  type QaRunRequest,
} from '../../shared/qaAgent';
import type { QaFramework } from '../../shared/qa';
import type { Id } from '../../shared/types';
import { readPref, writePref } from './prefs';

/**
 * Conversación de la web con el agente local (`munay-qa`) que corre en el equipo de la persona.
 * Va directa del navegador a 127.0.0.1: el servidor de Munay no interviene ni ve el catálogo.
 */

const PORT_KEY = 'munay-qa-agent-port';
const TOKEN_KEY = 'munay-qa-agent-token';

export const agentPort = (): number => {
  const n = Number(readPref(PORT_KEY, String(QA_AGENT_DEFAULT_PORT)));
  return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : QA_AGENT_DEFAULT_PORT;
};
export const setAgentPort = (port: number) => writePref(PORT_KEY, String(port));
const token = () => readPref(TOKEN_KEY, '');
const setToken = (value: string) => writePref(TOKEN_KEY, value);
const forgetAgentToken = () => setToken('');

/**
 * Comando para abrir el agente desde cualquier carpeta, suponiendo que el navegador lo guardó en
 * Descargas (lo habitual). En Windows es para PowerShell, la terminal por defecto.
 */
export function agentCommand(windows: boolean, origin: string, port: number): string {
  const file = windows ? '"$HOME\\Downloads\\munay-qa.mjs"' : '~/Downloads/munay-qa.mjs';
  return `node ${file} --munay ${origin}${port === QA_AGENT_DEFAULT_PORT ? '' : ` --puerto ${port}`}`;
}

/** Por qué falló: el agente no responde, respondió con un código, o respondió algo que no es suyo. */
export class AgentError extends Error {
  constructor(public code: QaAgentErrorCode | 'unreachable' | 'invalidResponse') {
    super(code);
  }
}

async function call<T>(method: string, path: string, body?: unknown, timeoutMs = 5000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`http://127.0.0.1:${agentPort()}${path}`, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token() ? { authorization: `Bearer ${token()}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
      credentials: 'omit',
    });
  } catch {
    throw new AgentError('unreachable');
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    throw new AgentError('invalidResponse');
  }
  if (!res.ok) {
    const code = (data as { code?: unknown } | null)?.code;
    if (code === 'unauthorized') forgetAgentToken();
    throw new AgentError((QA_AGENT_ERRORS as readonly unknown[]).includes(code) ? (code as QaAgentErrorCode) : 'invalidResponse');
  }
  return data as T;
}

/** ¿Está encendido? ¿Es nuestro agente? ¿Este navegador ya está enlazado? */
export async function agentStatus(): Promise<QaAgentStatus> {
  const s = await call<QaAgentStatus>('GET', '/v1/estado', undefined, 2500);
  if (s?.agent !== 'munay-qa' || typeof s.protocol !== 'number' || typeof s.sha256 !== 'string') throw new AgentError('invalidResponse');
  return { ...s, paired: s.paired === true && token() !== '' };
}

export async function pairAgent(code: string): Promise<void> {
  const res = await call<{ token?: unknown }>('POST', '/v1/enlazar', { code });
  if (typeof res.token !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(res.token)) throw new AgentError('invalidResponse');
  setToken(res.token);
}

export const linkedFolder = (repoId: Id) => call<{ folder: string | null; framework: QaFramework | null }>('GET', `/v1/repos/${encodeURIComponent(repoId)}`);
export const linkFolder = (repoId: Id, folder: string, framework: QaFramework) =>
  call<{ folder: string }>('PUT', `/v1/repos/${encodeURIComponent(repoId)}`, { folder, framework });
export const unlinkFolder = (repoId: Id) => call<{ ok: boolean }>('DELETE', `/v1/repos/${encodeURIComponent(repoId)}`);

/** El catálogo, comprobado antes de mostrarlo (forma y límites). */
export async function agentCatalog(repoId: Id): Promise<QaCatalog> {
  const catalog = parseQaCatalog(await call<unknown>('GET', `/v1/repos/${encodeURIComponent(repoId)}/catalogo`, undefined, 120_000));
  if (!catalog) throw new AgentError('invalidResponse');
  return catalog;
}

/** Configuración local del repositorio (`local.properties`…): claves sin valores secretos. */
const checkedConfig = (raw: unknown): QaLocalConfig => {
  const config = parseQaLocalConfig(raw);
  if (!config) throw new AgentError('invalidResponse');
  return config;
};
export const agentConfig = async (repoId: Id) => checkedConfig(await call<unknown>('GET', `/v1/repos/${encodeURIComponent(repoId)}/config`));
/** Guarda valores y quita claves; los valores van directo a tu equipo, nunca al servidor de Munay. */
export const saveAgentConfig = async (repoId: Id, file: string, set: Record<string, string>, remove: string[]) =>
  checkedConfig(await call<unknown>('PUT', `/v1/repos/${encodeURIComponent(repoId)}/config`, { file, set, remove }));
export const copyAgentConfig = async (repoId: Id, file: string) =>
  checkedConfig(await call<unknown>('POST', `/v1/repos/${encodeURIComponent(repoId)}/config/copiar`, { file }));

// ---------- Ejecución (Fase 3) ----------

/** Pide al agente ejecutar. Solo se envía qué ejecutar; el agente lo comprueba y arma el comando. */
export const startAgentRun = (repoId: Id, request: QaRunRequest) => call<unknown>('POST', `/v1/repos/${encodeURIComponent(repoId)}/ejecutar`, request, 120_000);

/** La última ejecución y su salida desde la línea `since`. */
export async function agentRunLog(since: number): Promise<QaRunLog> {
  const log = parseQaRunLog(await call<unknown>('GET', `/v1/ejecucion?desde=${since}`));
  if (!log) throw new AgentError('invalidResponse');
  return log;
}
export const stopAgentRun = () => call<unknown>('POST', '/v1/ejecucion/detener', {});
export const openAgentReport = () => call<unknown>('POST', '/v1/ejecucion/reporte', {});
