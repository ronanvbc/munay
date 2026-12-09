import { AGENT_KINDS, AGENT_LIMITS, type AgentAdminState, type AgentKind, type AgentMessage, type AgentStatus } from '../../../shared/agent';
import { isLanguage, SOURCE_LANGUAGE } from '../../../shared/languages';
import type { AgentSettingsRow } from '../../data/repo';
import { HttpError } from '../../http/errors';
import { readJson, type RouteDef } from '../../http/request';
import type { AppContext } from '../context';
import { chatCompletion, type AgentConnection } from './client';
import { systemPrompt } from './prompt';
import { agentUrlProblem, normalizeAgentUrl } from './url';

/** «Propósito» con el que se cifra la clave: un valor cifrado para otro campo no sirve aquí. */
const KEY_PURPOSE = 'agent.apiKey';

/** Como mucho 30 mensajes al agente cada 10 minutos por persona: protege del gasto descontrolado. */
class ChatLimiter {
  private sent = new Map<string, number[]>();
  allow(userId: string, now: number): boolean {
    const recent = (this.sent.get(userId) ?? []).filter((at) => now - at < 600_000);
    if (recent.length >= 30) return false;
    recent.push(now);
    this.sent.set(userId, recent);
    return true;
  }
}

const invalid = (message: string, code: 'agent.invalidSettings' | 'agent.invalidModel' | 'agent.invalidMessages') => new HttpError(400, message, code);

/** Lo que el administrador envía desde el formulario, ya comprobado. `apiKey`: undefined = conservar la guardada. */
interface SettingsInput {
  kind: AgentKind;
  baseUrl: string;
  model: string;
  apiKey: string | null | undefined;
}

function parseSettings(body: Record<string, unknown>): SettingsInput {
  if (!(AGENT_KINDS as readonly unknown[]).includes(body.kind)) throw invalid('Tipo de conexión no válido.', 'agent.invalidSettings');
  if (typeof body.baseUrl !== 'string') throw new HttpError(400, 'Dirección no válida.', 'agent.invalidUrl');
  const model = typeof body.model === 'string' ? body.model.trim() : '';
  // Nombres como «gpt-5-mini», «llama3.2:3b» u «openai/gpt-oss-20b»: sin espacios ni caracteres de control.
  if (!model || model.length > AGENT_LIMITS.modelChars || /[\s\p{Cc}]/u.test(model)) throw invalid('Indica el nombre del modelo.', 'agent.invalidModel');
  let apiKey: string | null | undefined;
  if (body.apiKey === undefined) apiKey = undefined;
  else if (body.apiKey === null || body.apiKey === '') apiKey = null;
  else if (typeof body.apiKey === 'string' && body.apiKey.trim() && body.apiKey.trim().length <= AGENT_LIMITS.keyChars && !/\s/.test(body.apiKey.trim()))
    apiKey = body.apiKey.trim();
  else throw invalid('Clave de API no válida.', 'agent.invalidSettings');
  return { kind: body.kind as AgentKind, baseUrl: normalizeAgentUrl(body.baseUrl), model, apiKey };
}

function parseMessages(raw: unknown): AgentMessage[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > AGENT_LIMITS.messages) throw invalid('Conversación no válida.', 'agent.invalidMessages');
  const messages = raw.map((m) => {
    const { role, content } = (m ?? {}) as Record<string, unknown>;
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string' || !content.trim() || content.length > AGENT_LIMITS.messageChars)
      throw invalid('Conversación no válida.', 'agent.invalidMessages');
    return { role, content: content.trim() } as AgentMessage;
  });
  if (messages[messages.length - 1].role !== 'user') throw invalid('Conversación no válida.', 'agent.invalidMessages');
  return messages;
}

/**
 * Agente de IA: su configuración (solo administradores) y la conversación (cualquier persona con
 * sesión). La clave de API se guarda cifrada y nunca vuelve al navegador; munay hace de intermediario
 * entre la web y la IA.
 */
export function agentRoutes({ repo, audit, opts }: AppContext): RouteDef[] {
  const secrets = opts.secrets ?? null;
  const limiter = new ChatLimiter();

  const view = (row: AgentSettingsRow | undefined): AgentAdminState => ({
    canStoreKeys: secrets !== null,
    settings: row
      ? { kind: row.kind, baseUrl: row.base_url, model: row.model, hasKey: row.api_key_sealed !== null, keyHint: row.api_key_hint, updatedAt: row.updated_at }
      : null,
  });

  const openKey = (sealed: string): string => {
    if (!secrets) throw new HttpError(503, 'Falta MUNAY_SECRET_KEY en la configuración del servidor.', 'agent.keyUnreadable');
    try {
      return secrets.open(sealed, KEY_PURPOSE);
    } catch {
      // La llave del servidor cambió desde que se guardó la clave: hay que volver a escribirla.
      throw new HttpError(503, 'No se puede leer la clave de API guardada. Vuelve a escribirla en Administración.', 'agent.keyUnreadable');
    }
  };

  /** Conexión guardada, lista para usar (o null si no hay configuración). */
  const savedConnection = async (): Promise<AgentConnection | null> => {
    const row = await repo.agentSettings();
    if (!row) return null;
    return { baseUrl: row.base_url, model: row.model, apiKey: row.api_key_sealed ? openKey(row.api_key_sealed) : null };
  };

  /** Comprueba lo que envía el formulario y lo combina con la clave guardada si no se escribió otra. */
  const resolveInput = async (body: Record<string, unknown>) => {
    const input = parseSettings(body);
    const row = await repo.agentSettings();
    const keepSaved = input.apiKey === undefined && row?.api_key_sealed ? row.api_key_sealed : null;
    const hasKey = typeof input.apiKey === 'string' || keepSaved !== null;
    if (input.kind === 'api' && !hasKey) throw new HttpError(400, 'Una conexión por API necesita su clave.', 'agent.keyRequired');
    const problem = agentUrlProblem(input.baseUrl, hasKey);
    if (problem === 'invalid') throw new HttpError(400, 'Dirección no válida: debe empezar por http:// o https://.', 'agent.invalidUrl');
    if (problem === 'insecure')
      throw new HttpError(400, 'Con una clave de API la dirección debe usar https:// (salvo en este mismo equipo).', 'agent.insecureUrl');
    if (typeof input.apiKey === 'string' && !secrets)
      throw new HttpError(400, 'Falta MUNAY_SECRET_KEY en la configuración del servidor: sin ella no se guardan claves.', 'agent.noSecretKey');
    return { input, keepSaved };
  };

  return [
    [
      'GET',
      '/api/agent/status',
      'user',
      async (): Promise<AgentStatus> => {
        const row = await repo.agentSettings();
        return { configured: Boolean(row) };
      },
    ],

    [
      'POST',
      '/api/agent/chat',
      'user',
      async (r) => {
        const me = r.user!;
        const body = await readJson(r, 256 * 1024);
        const messages = parseMessages(body.messages);
        const conn = await savedConnection();
        if (!conn) throw new HttpError(409, 'El agente aún no está configurado.', 'agent.notConfigured');
        if (!limiter.allow(me.id, Date.now())) throw new HttpError(429, 'Demasiados mensajes seguidos. Espera unos minutos.', 'agent.tooManyRequests');
        const language = isLanguage(body.language) ? body.language : isLanguage(me.ui_language) ? me.ui_language : SOURCE_LANGUAGE;
        const reply = await chatCompletion(conn, [{ role: 'system', content: systemPrompt(language, me.name) }, ...messages], {
          maxTokens: AGENT_LIMITS.replyTokens,
        });
        if (!reply) throw new HttpError(502, 'La IA respondió vacío.', 'agent.emptyReply');
        return { reply };
      },
    ],

    ['GET', '/api/admin/agent', 'admin', async () => view(await repo.agentSettings())],

    [
      'PUT',
      '/api/admin/agent',
      'admin',
      async (r) => {
        const { input, keepSaved } = await resolveInput(await readJson(r));
        const newKey = typeof input.apiKey === 'string' ? input.apiKey : null;
        const before = await repo.agentSettings();
        await repo.saveAgentSettings({
          kind: input.kind,
          base_url: input.baseUrl,
          model: input.model,
          api_key_sealed: newKey ? secrets!.seal(newKey, KEY_PURPOSE) : keepSaved,
          api_key_hint: newKey ? newKey.slice(-4) : keepSaved ? (before?.api_key_hint ?? null) : null,
          updated_at: Date.now(),
        });
        // La auditoría dice qué cambió, nunca la clave.
        const keyNote = newKey ? ' · clave de API nueva' : input.apiKey === null && before?.api_key_sealed ? ' · clave de API quitada' : '';
        await audit(r.user, 'Agente de IA configurado', `${input.kind === 'api' ? 'API' : 'IA local'} · ${input.baseUrl} · ${input.model}${keyNote}`);
        return view(await repo.agentSettings());
      },
    ],

    [
      'DELETE',
      '/api/admin/agent',
      'admin',
      async (r) => {
        await repo.deleteAgentSettings();
        await audit(r.user, 'Agente de IA desactivado', 'Configuración y clave de API borradas');
        return view(undefined);
      },
    ],

    [
      'POST',
      '/api/admin/agent/test',
      'admin',
      async (r) => {
        // Prueba lo que hay en el formulario, aunque aún no se haya guardado.
        const { input, keepSaved } = await resolveInput(await readJson(r));
        const apiKey = typeof input.apiKey === 'string' ? input.apiKey : keepSaved ? openKey(keepSaved) : null;
        await chatCompletion({ baseUrl: input.baseUrl, model: input.model, apiKey }, [{ role: 'user', content: 'Responde solo: OK' }], {
          maxTokens: 32,
          timeoutMs: 60_000,
        });
        return { ok: true };
      },
    ],
  ];
}
