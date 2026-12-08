import { ArrowUp, Bot, Bug, ClipboardList, FolderPlus } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AGENT_LIMITS, type AgentMessage, type AgentStatus } from '../../../shared/agent';
import { can } from '../../../shared/permissions';
import type esAgent from '../../locales/es/agent.json';
import { Markdown } from '../../components/content/RichText';
import { PageHeader } from '../../components/PageHeader';
import { api, ApiError, errorMessage } from '../../lib/api';
import { currentLanguage } from '../../lib/i18n';
import { useStore } from '../../lib/store';

type Suggestion = Exclude<keyof (typeof esAgent)['suggestions'], 'label'>;

/**
 * Mensajes de la conversación. Los errores se guardan como error (no como texto) para que se
 * vuelvan a escribir en el idioma elegido si la persona lo cambia a mitad de conversación.
 */
type NewMessage = { from: 'person'; text: string } | { from: 'agent'; text: string } | { from: 'agent'; error: unknown };
type Message = NewMessage & { id: number };

const SUGGESTIONS: { key: Suggestion; icon: typeof Bot }[] = [
  { key: 'createProject', icon: FolderPlus },
  { key: 'weeklyReport', icon: ClipboardList },
  { key: 'reportIssue', icon: Bug },
];

/** Lo que se envía a la IA: los mensajes con texto (no los errores), los más recientes. */
function history(messages: Message[]): AgentMessage[] {
  return messages
    .flatMap((m): AgentMessage[] => ('text' in m ? [{ role: m.from === 'person' ? 'user' : 'assistant', content: m.text }] : []))
    .slice(-AGENT_LIMITS.messages);
}

/**
 * Agente de IA de Munay. La conversación vive en esta pantalla (se pierde al salir); el servidor
 * hace de intermediario con la IA configurada en Administración, así la clave nunca llega aquí.
 */
export function AgentPage() {
  const { t } = useTranslation(['agent', 'app']);
  const { me } = useStore();
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const nextId = useRef(1);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const ready = status?.configured === true;

  useEffect(() => {
    api
      .get<AgentStatus>('/api/agent/status')
      .then(setStatus)
      .catch(() => setStatus({ configured: false }));
  }, []);

  // Cada mensaje nuevo (y el «Pensando…») queda a la vista.
  // biome-ignore lint/correctness/useExhaustiveDependencies: el número de mensajes y busy son el disparador.
  useEffect(() => {
    if (messages.length) end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, busy]);

  const add = (message: NewMessage): Message => {
    const added = { ...message, id: nextId.current++ };
    setMessages((list) => [...list, added]);
    return added;
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || busy || !ready || text.length > AGENT_LIMITS.messageChars) return;
    const mine = add({ from: 'person', text });
    setDraft('');
    setBusy(true);
    try {
      const { reply } = await api.post<{ reply: string }>('/api/agent/chat', { language: currentLanguage(), messages: history([...messages, mine]) });
      add({ from: 'agent', text: reply });
    } catch (e) {
      add({ from: 'agent', error: e });
      // Lo desactivaron mientras tanto: la pantalla vuelve a decir que falta configurarlo.
      if (e instanceof ApiError && e.code === 'agent.notConfigured') setStatus({ configured: false });
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send();
  };

  // Enter envía; Mayús + Enter hace una línea nueva. Mientras se compone un carácter (acentos con
  // teclado japonés, chino…) Enter confirma el carácter y no envía.
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  // Una sugerencia no se envía sola: deja el comienzo escrito para completarlo.
  const suggest = (key: Suggestion) => {
    setDraft(t(($) => $.suggestions[key].prompt));
    input.current?.focus();
  };

  const notReady =
    status && !ready ? (
      <div className="agent-setup">
        <strong>{t(($) => $.status.notConfiguredTitle)}</strong>
        {can(me, 'admin.console') ? (
          <>
            <span>{t(($) => $.status.notConfiguredAdmin)}</span>
            <a className="btn btn-primary btn-sm" href="/admin?seccion=agente">
              {t(($) => $.status.configure)}
            </a>
          </>
        ) : (
          <span>{t(($) => $.status.notConfiguredMember)}</span>
        )}
      </div>
    ) : null;

  return (
    <div className="page">
      <PageHeader title={t(($) => $.app.nav.agent)} icon={<Bot size={18} className="muted" />} />
      <div className="agent">
        <div className="agent-log" role="log" aria-live="polite" aria-label={t(($) => $.conversation)}>
          <div className="agent-column">
            {messages.length === 0 ? (
              <div className="agent-intro">
                <Bot size={30} className="agent-intro-icon" />
                <h2>{t(($) => $.intro.title)}</h2>
                <p>{t(($) => $.intro.body)}</p>
                {!status && <p className="muted">{t(($) => $.status.checking)}</p>}
                {notReady}
                {ready && (
                  <ul className="agent-suggestions" aria-label={t(($) => $.suggestions.label)}>
                    {SUGGESTIONS.map(({ key, icon: Icon }) => (
                      <li key={key}>
                        <button type="button" className="chip" onClick={() => suggest(key)}>
                          <Icon size={14} /> {t(($) => $.suggestions[key].title)}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <>
                {messages.map((m) => (
                  <div key={m.id} className={`agent-msg agent-msg-${m.from}`}>
                    {m.from === 'agent' && (
                      <span className="agent-avatar" aria-hidden="true">
                        <Bot size={15} />
                      </span>
                    )}
                    <div className={`agent-bubble${'error' in m ? ' agent-bubble-error' : ''}`}>
                      <span className="sr-only">{m.from === 'agent' ? t(($) => $.speaker.agent) : t(($) => $.speaker.you)}: </span>
                      {'error' in m ? errorMessage(m.error) : m.from === 'agent' ? <Markdown source={m.text} /> : m.text}
                    </div>
                  </div>
                ))}
                {busy && (
                  <div className="agent-msg agent-msg-agent">
                    <span className="agent-avatar" aria-hidden="true">
                      <Bot size={15} />
                    </span>
                    <div className="agent-bubble agent-thinking">{t(($) => $.thinking)}</div>
                  </div>
                )}
                {notReady}
              </>
            )}
            <div ref={end} />
          </div>
        </div>
        <form className="agent-composer-wrap" onSubmit={submit}>
          <div className="agent-composer agent-column">
            <textarea
              ref={input}
              autoFocus
              rows={1}
              value={draft}
              maxLength={AGENT_LIMITS.messageChars}
              disabled={!ready}
              placeholder={t(($) => $.composer.placeholder)}
              aria-label={t(($) => $.composer.label)}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
            />
            <button
              type="submit"
              className="btn btn-primary agent-send"
              disabled={!ready || busy || !draft.trim()}
              aria-label={t(($) => $.composer.send)}
              title={t(($) => $.composer.send)}
            >
              <ArrowUp size={16} />
            </button>
          </div>
          <p className="agent-hint muted">{t(($) => $.composer.hint)}</p>
        </form>
      </div>
    </div>
  );
}
