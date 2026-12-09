import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { isQaFrameworkReady, QA_FRAMEWORKS, type QaFramework } from '../shared/qa';
import { QA_AGENT_PROTOCOL, QA_AGENT_REPO_ID, QA_CONFIG_LIMITS, type QaAgentErrorCode, type QaAgentStatus } from '../shared/qaAgent';
import { type AgentConfig, MAX_TOKENS } from './config';
import { karateCatalog } from './karate';
import { hashToken, newToken, type Pairing, sameHash } from './pairing';
import { ConfigError, copyLocalConfig, readLocalConfig, writeLocalConfig } from './localConfig';
import { RunError, type RunManager } from './runner';
import { checkFolder, scanProject } from './scan';

/** Lo que el agente cuenta en su consola (la CLI lo redacta en el idioma del equipo). */
type AgentEvent =
  | { kind: 'paired' }
  | { kind: 'pairFailed'; reason: 'badCode' | 'codeExpired' | 'tooManyAttempts' }
  | { kind: 'linked'; folder: string }
  | { kind: 'unlinked' }
  | { kind: 'rejectedOrigin'; origin: string }
  | { kind: 'configSaved'; file: string; keys: number };

export interface AgentServerDeps {
  /** Única web a la que atiende (el `Origin` exacto que envía el navegador). */
  origin: string;
  config: AgentConfig;
  save: () => Promise<void>;
  pairing: Pairing;
  /** SHA-256 del archivo del agente (para que la web sepa si hay una versión nueva). */
  sha256: string;
  /** Ejecuciones (Fase 3). Sin él, el agente no ejecuta nada. */
  runs?: RunManager;
  onEvent?: (e: AgentEvent) => void;
  now?: () => number;
}

const BODY_LIMIT = 16 * 1024;

interface Ctx {
  res: ServerResponse;
  cors: string | null;
}

class AgentError extends Error {
  constructor(
    public status: number,
    public code: QaAgentErrorCode,
  ) {
    super(code);
  }
}

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((ok, fail) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > BODY_LIMIT) {
        fail(new AgentError(413, 'badRequest'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        const data = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error('no es un objeto');
        ok(data as Record<string, unknown>);
      } catch {
        fail(new AgentError(400, 'badRequest'));
      }
    });
    req.on('error', fail);
  });
}

/**
 * Servidor HTTP del agente. Defensas, en este orden:
 *   1. `Host` debe ser 127.0.0.1 o localhost con nuestro puerto: frena el «DNS rebinding» (una web
 *      ajena que se hace pasar por tu propio equipo).
 *   2. `Origin` debe ser exactamente la web de Munay configurada: cualquier otra página que visites
 *      recibe un rechazo y el navegador no le deja leer nada (CORS solo para esa web).
 *   3. Todo salvo `/v1/estado` y `/v1/enlazar` exige el token obtenido con el código de enlace.
 * Solo escucha en 127.0.0.1 (lo decide quien llama a `listen`).
 */
export function createAgentServer(deps: AgentServerDeps): Server {
  const now = deps.now ?? Date.now;
  const server = createServer((req, res) => {
    // Cada petición lleva su propio «origen permitido»: las respuestas de error también lo necesitan.
    const ctx: Ctx = { res, cors: null };
    void handle(req, ctx).catch((e: unknown) => {
      const err = e instanceof AgentError ? e : new AgentError(500, 'badRequest');
      if (!(e instanceof AgentError)) console.error(e);
      json(ctx, err.status, { code: err.code });
    });
  });

  const json = ({ res, cors: corsOrigin }: Ctx, status: number, body: unknown) => {
    if (res.headersSent) return;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    if (corsOrigin) Object.assign(headers, corsHeaders(corsOrigin));
    res.writeHead(status, headers);
    res.end(JSON.stringify(body));
  };

  const tokenOk = (req: IncomingMessage) => {
    const token = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) return false;
    const hash = hashToken(token);
    return deps.config.tokens.some((t) => sameHash(t.hash, hash));
  };

  async function handle(req: IncomingMessage, ctx: Ctx) {
    const { res } = ctx;
    const port = (server.address() as AddressInfo).port;
    const host = req.headers.host ?? '';
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) throw new AgentError(403, 'badHost');
    const origin = req.headers.origin ?? '';
    if (origin !== deps.origin) {
      deps.onEvent?.({ kind: 'rejectedOrigin', origin: origin.slice(0, 200) || '—' });
      throw new AgentError(403, 'badOrigin');
    }
    ctx.cors = origin;
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders(origin));
      res.end();
      return;
    }

    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    if (req.method === 'GET' && path === '/v1/estado') {
      const status: QaAgentStatus = { agent: 'munay-qa', protocol: QA_AGENT_PROTOCOL, sha256: deps.sha256, node: process.versions.node, paired: tokenOk(req) };
      return json(ctx, 200, status);
    }
    if (req.method === 'POST' && path === '/v1/enlazar') {
      const body = await readBody(req);
      const result = deps.pairing.verify(typeof body.code === 'string' ? body.code.slice(0, 20) : '');
      if (result !== 'ok') {
        deps.onEvent?.({ kind: 'pairFailed', reason: result });
        throw new AgentError(result === 'tooManyAttempts' ? 429 : 400, result === 'badCode' ? 'badCode' : result);
      }
      const token = newToken();
      deps.config.tokens = [...deps.config.tokens, { hash: hashToken(token), createdAt: now() }].slice(-MAX_TOKENS);
      await deps.save();
      deps.onEvent?.({ kind: 'paired' });
      return json(ctx, 200, { token });
    }

    if (!tokenOk(req)) throw new AgentError(401, 'unauthorized');

    // Ejecución en curso o última: salida, detener y abrir el reporte.
    if (path.startsWith('/v1/ejecucion')) {
      const runs = deps.runs;
      if (!runs) throw new AgentError(404, 'notFound');
      try {
        if (req.method === 'GET' && path === '/v1/ejecucion') {
          const since = Number(new URL(req.url ?? '/', 'http://127.0.0.1').searchParams.get('desde') ?? 0);
          return json(ctx, 200, runs.log(Number.isInteger(since) && since >= 0 ? since : 0));
        }
        if (req.method === 'POST' && path === '/v1/ejecucion/detener') {
          runs.stop();
          return json(ctx, 200, { ok: true });
        }
        if (req.method === 'POST' && path === '/v1/ejecucion/reporte') {
          runs.openReport();
          return json(ctx, 200, { ok: true });
        }
      } catch (e) {
        if (e instanceof RunError) throw new AgentError(e.code === 'noRun' || e.code === 'noReport' ? 404 : 400, e.code);
        throw e;
      }
      throw new AgentError(404, 'notFound');
    }

    const m = /^\/v1\/repos\/([^/]+)(\/catalogo|\/config|\/config\/copiar|\/ejecutar)?$/.exec(path);
    if (!m || !QA_AGENT_REPO_ID.test(m[1])) throw new AgentError(404, 'notFound');
    const repoId = m[1];
    const linked = deps.config.repos[repoId];

    // Ejecutar: la petición se comprueba contra un catálogo recién leído (nada de comandos de la web).
    if (m[2] === '/ejecutar') {
      if (req.method !== 'POST' || !deps.runs) throw new AgentError(404, 'notFound');
      if (!linked) throw new AgentError(404, 'notLinked');
      if (!isQaFrameworkReady(linked.framework)) throw new AgentError(400, 'frameworkNotReady');
      if ((await checkFolder(linked.folder)) === 'folderInvalid') throw new AgentError(400, 'folderInvalid');
      const body = await readBody(req);
      if (deps.runs.running) throw new AgentError(409, 'runInProgress');
      try {
        const catalog = await karateCatalog(await scanProject(linked.folder, now()));
        return json(ctx, 200, await deps.runs.start(repoId, linked.folder, catalog, body, now));
      } catch (e) {
        if (e instanceof RunError) throw new AgentError(e.code === 'runInProgress' ? 409 : 400, e.code);
        throw e;
      }
    }

    // Configuración local (local.properties…): leer sin secretos, guardar y copiar de la carpeta anterior.
    if (m[2]?.startsWith('/config')) {
      if (!linked) throw new AgentError(404, 'notLinked');
      if ((await checkFolder(linked.folder)) === 'folderInvalid') throw new AgentError(400, 'folderInvalid');
      try {
        if (m[2] === '/config' && req.method === 'GET') return json(ctx, 200, await readLocalConfig(linked.folder, linked.previousFolder));
        const body = await readBody(req);
        const file = typeof body.file === 'string' ? body.file : '';
        if (m[2] === '/config' && req.method === 'PUT') {
          const set = body.set ?? {};
          const remove = body.remove ?? [];
          if (typeof set !== 'object' || set === null || Array.isArray(set) || !Array.isArray(remove)) throw new AgentError(400, 'badRequest');
          if (Object.keys(set).length + remove.length > QA_CONFIG_LIMITS.keys) throw new AgentError(400, 'badRequest');
          await writeLocalConfig(linked.folder, file, set as Record<string, string>, remove as string[]);
          deps.onEvent?.({ kind: 'configSaved', file, keys: Object.keys(set).length + remove.length });
          return json(ctx, 200, await readLocalConfig(linked.folder, linked.previousFolder));
        }
        if (m[2] === '/config/copiar' && req.method === 'POST') {
          if (!linked.previousFolder) throw new AgentError(400, 'configNotFound');
          await copyLocalConfig(linked.folder, linked.previousFolder, file);
          deps.onEvent?.({ kind: 'configSaved', file, keys: 0 });
          return json(ctx, 200, await readLocalConfig(linked.folder, linked.previousFolder));
        }
      } catch (e) {
        if (e instanceof ConfigError) throw new AgentError(400, e.code);
        throw e;
      }
      throw new AgentError(404, 'notFound');
    }

    if (m[2]) {
      if (req.method !== 'GET') throw new AgentError(404, 'notFound');
      if (!linked) throw new AgentError(404, 'notLinked');
      if (!isQaFrameworkReady(linked.framework)) throw new AgentError(400, 'frameworkNotReady');
      if ((await checkFolder(linked.folder)) === 'folderInvalid') throw new AgentError(400, 'folderInvalid');
      return json(ctx, 200, await karateCatalog(await scanProject(linked.folder, now())));
    }

    if (req.method === 'GET') return json(ctx, 200, linked ? { folder: linked.folder, framework: linked.framework } : { folder: null, framework: null });
    if (req.method === 'PUT') {
      const body = await readBody(req);
      if (!(QA_FRAMEWORKS as readonly unknown[]).includes(body.framework)) throw new AgentError(400, 'badRequest');
      const framework = body.framework as QaFramework;
      if (!isQaFrameworkReady(framework)) throw new AgentError(400, 'frameworkNotReady');
      if (typeof body.folder !== 'string') throw new AgentError(400, 'folderInvalid');
      const folder = body.folder.trim() ? resolve(body.folder.trim()) : '';
      const check = await checkFolder(folder);
      if (check !== 'ok') throw new AgentError(400, check);
      // Se recuerda la carpeta anterior para ofrecer copiar su configuración local.
      const previousFolder = linked && linked.folder !== folder ? linked.folder : linked?.previousFolder;
      deps.config.repos[repoId] = { folder, framework, linkedAt: now(), ...(previousFolder ? { previousFolder } : {}) };
      await deps.save();
      deps.onEvent?.({ kind: 'linked', folder });
      return json(ctx, 200, { folder, framework });
    }
    if (req.method === 'DELETE') {
      delete deps.config.repos[repoId];
      await deps.save();
      deps.onEvent?.({ kind: 'unlinked' });
      return json(ctx, 200, { ok: true });
    }
    throw new AgentError(404, 'notFound');
  }

  return server;
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    // Chrome pide permiso explícito para que una web pública hable con tu propio equipo.
    'Access-Control-Allow-Private-Network': 'true',
    'Access-Control-Max-Age': '600',
  };
}
