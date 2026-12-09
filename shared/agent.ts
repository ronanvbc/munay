/**
 * Agente de IA: lo que comparten servidor y web. Munay habla con la IA en el formato «compatible
 * con OpenAI» (POST <dirección>/chat/completions), que aceptan OpenAI, Anthropic, OpenRouter, Groq,
 * Mistral… y también las IA locales (Ollama, LM Studio): basta con dirección, modelo y, si hace
 * falta, una clave de API.
 */

/** api: un proveedor en internet, con clave · local: una IA en tu equipo o servidor (Ollama, LM Studio). */
export const AGENT_KINDS = ['api', 'local'] as const;
export type AgentKind = (typeof AGENT_KINDS)[number];

/** Direcciones habituales para rellenar el formulario; el administrador puede escribir otra. */
export const AGENT_PRESETS: { id: string; kind: AgentKind; name: string; baseUrl: string }[] = [
  { id: 'openai', kind: 'api', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  { id: 'anthropic', kind: 'api', name: 'Anthropic (Claude)', baseUrl: 'https://api.anthropic.com/v1' },
  { id: 'openrouter', kind: 'api', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
  { id: 'ollama', kind: 'local', name: 'Ollama', baseUrl: 'http://localhost:11434/v1' },
  { id: 'lmstudio', kind: 'local', name: 'LM Studio', baseUrl: 'http://localhost:1234/v1' },
];

/** Topes de una conversación: evitan gastar tokens (y dinero) de más. */
export const AGENT_LIMITS = {
  /** Mensajes de la conversación que se envían a la IA (los más recientes). */
  messages: 20,
  /** Caracteres de un mensaje. */
  messageChars: 4000,
  /** Longitud máxima de cada respuesta de la IA, en tokens. */
  replyTokens: 1024,
  modelChars: 200,
  urlChars: 500,
  keyChars: 1000,
} as const;

export interface AgentMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Lo que ve cualquier persona: si el agente está listo para usarse. */
export interface AgentStatus {
  configured: boolean;
}

/**
 * Configuración tal como la ve el administrador. La clave de API nunca sale del servidor: solo se
 * informa si hay una guardada y sus últimos 4 caracteres, para reconocerla.
 */
interface AgentSettingsView {
  kind: AgentKind;
  baseUrl: string;
  model: string;
  hasKey: boolean;
  keyHint: string | null;
  updatedAt: number;
}

export interface AgentAdminState {
  settings: AgentSettingsView | null;
  /** El servidor tiene su llave de cifrado (MUNAY_SECRET_KEY): sin ella no se guardan claves de API. */
  canStoreKeys: boolean;
}
