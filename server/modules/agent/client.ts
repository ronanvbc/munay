import type { ErrorCode } from '../../../shared/errors';
import { HttpError } from '../../http/errors';

/** A qué IA se conecta munay: dirección «compatible con OpenAI», modelo y clave (si hace falta). */
export interface AgentConnection {
  baseUrl: string;
  model: string;
  apiKey: string | null;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface ChatOptions {
  maxTokens: number;
  timeoutMs?: number;
}

const fail = (status: number, message: string, code: ErrorCode) => new HttpError(status, message, code);

/** Error de red o de tiempo al llamar al proveedor (sin conexión, dirección equivocada…). */
function connectionError(e: unknown): HttpError {
  const name = e instanceof Error ? e.name : '';
  if (name === 'TimeoutError' || name === 'AbortError') return fail(504, 'La IA tardó demasiado en responder.', 'agent.timeout');
  return fail(502, 'No se pudo conectar con la IA. Revisa la dirección y que el servicio esté encendido.', 'agent.unreachable');
}

/** Respuesta de error del proveedor → código que la web traduce. El detalle solo va al registro. */
function statusError(status: number, body: string): HttpError {
  if (status === 401 || status === 403) return fail(502, 'La clave de API no es válida o no tiene permiso.', 'agent.invalidKey');
  if (status === 404) return fail(502, 'El proveedor no encuentra ese modelo (o la dirección no es la correcta).', 'agent.modelNotFound');
  if (status === 429) return fail(503, 'El proveedor está saturado o se alcanzó el límite de uso. Prueba más tarde.', 'agent.providerBusy');
  console.warn(`Agente de IA: el proveedor respondió ${status}: ${body.slice(0, 300)}`);
  return fail(502, 'El proveedor de IA devolvió un error.', 'agent.providerError');
}

/** El texto de la respuesta: una cadena o, en algunos proveedores, una lista de partes de texto. */
function replyText(data: unknown): string | null {
  const content = (data as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content))
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  return null;
}

/**
 * Pide una respuesta a la IA (POST <dirección>/chat/completions) y devuelve su texto, que puede
 * estar vacío. La clave viaja solo en la cabecera Authorization hacia el proveedor; nunca se
 * registra. Las redirecciones se rechazan para que la clave no acabe en otro sitio.
 *
 * Los modelos recientes de OpenAI exigen `max_completion_tokens` en lugar de `max_tokens`, que es
 * el que entienden los demás: se envía `max_tokens` y, si el proveedor lo rechaza por eso, se
 * repite una vez con el otro nombre.
 */
export async function chatCompletion(conn: AgentConnection, messages: ChatMessage[], opts: ChatOptions): Promise<string> {
  const attempt = async (limitField: 'max_tokens' | 'max_completion_tokens') => {
    let res: Response;
    try {
      res = await fetch(`${conn.baseUrl}/chat/completions`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(opts.timeoutMs ?? 90_000),
        headers: { 'content-type': 'application/json', ...(conn.apiKey ? { authorization: `Bearer ${conn.apiKey}` } : {}) },
        body: JSON.stringify({ model: conn.model, messages, stream: false, [limitField]: opts.maxTokens }),
      });
      return { status: res.status, body: await res.text() };
    } catch (e) {
      throw connectionError(e);
    }
  };

  let r = await attempt('max_tokens');
  if (r.status === 400 && r.body.includes('max_completion_tokens')) r = await attempt('max_completion_tokens');
  if (r.status < 200 || r.status >= 300) throw statusError(r.status, r.body);
  let data: unknown;
  try {
    data = JSON.parse(r.body);
  } catch {
    throw fail(502, 'La respuesta de la IA no tiene el formato esperado.', 'agent.providerError');
  }
  const text = replyText(data);
  if (text === null) throw fail(502, 'La respuesta de la IA no tiene el formato esperado.', 'agent.providerError');
  return text;
}
