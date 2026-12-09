import { Bot, PlugZap } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AGENT_PRESETS, type AgentAdminState, type AgentKind } from '../../../shared/agent';
import { PasswordInput } from '../../components/PasswordInput';
import { api, errorMessage } from '../../lib/api';
import { formatDateTime } from '../../lib/format';

const CUSTOM = 'custom';
const presetsOf = (kind: AgentKind) => AGENT_PRESETS.filter((p) => p.kind === kind);
const presetFor = (kind: AgentKind, baseUrl: string) => presetsOf(kind).find((p) => p.baseUrl === baseUrl)?.id ?? CUSTOM;

/** Resultado de la última acción, para mostrarlo bajo el formulario. */
type Outcome = { ok: 'tested' | 'saved' } | { error: unknown } | null;

/**
 * Administración → Agente de IA: a qué IA se conecta munay. La clave de API se escribe aquí, viaja
 * una vez al servidor, se guarda cifrada y nunca vuelve: el formulario solo sabe si hay una y en qué
 * termina.
 */
export function AgentSettings() {
  const { t } = useTranslation(['agent', 'common']);
  const [state, setState] = useState<AgentAdminState | null>(null);
  const [kind, setKind] = useState<AgentKind>('local');
  const [preset, setPreset] = useState(presetsOf('local')[0].id);
  const [baseUrl, setBaseUrl] = useState(presetsOf('local')[0].baseUrl);
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [removeKey, setRemoveKey] = useState(false);
  const [busy, setBusy] = useState<'test' | 'save' | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);

  // Muestra lo que devuelve el servidor y vacía el campo de la clave (nunca se rellena con la guardada).
  const show = useCallback((next: AgentAdminState) => {
    setState(next);
    setApiKey('');
    setRemoveKey(false);
    const s = next.settings;
    if (!s) return;
    setKind(s.kind);
    setBaseUrl(s.baseUrl);
    setPreset(presetFor(s.kind, s.baseUrl));
    setModel(s.model);
  }, []);

  useEffect(() => {
    api
      .get<AgentAdminState>('/api/admin/agent')
      .then(show)
      .catch((e: unknown) => setOutcome({ error: e }));
  }, [show]);

  if (!state) return outcome && 'error' in outcome ? <p className="error">{errorMessage(outcome.error)}</p> : null;

  const saved = state.settings;
  const keepsKey = Boolean(saved?.hasKey) && !removeKey && !apiKey.trim();
  // undefined = conservar la clave guardada · null = quitarla · texto = la nueva.
  const payload = () => ({ kind, baseUrl, model, apiKey: apiKey.trim() ? apiKey.trim() : removeKey ? null : undefined });

  const changeKind = (next: AgentKind) => {
    setKind(next);
    const first = presetsOf(next)[0];
    setPreset(first.id);
    setBaseUrl(first.baseUrl);
    setOutcome(null);
  };

  const changePreset = (id: string) => {
    setPreset(id);
    const p = AGENT_PRESETS.find((x) => x.id === id);
    if (p) setBaseUrl(p.baseUrl);
    setOutcome(null);
  };

  const run = async (what: 'test' | 'save') => {
    setBusy(what);
    setOutcome(null);
    try {
      if (what === 'test') {
        await api.post('/api/admin/agent/test', payload());
        setOutcome({ ok: 'tested' });
      } else {
        show(await api.put<AgentAdminState>('/api/admin/agent', payload()));
        setOutcome({ ok: 'saved' });
      }
    } catch (e) {
      setOutcome({ error: e });
    } finally {
      setBusy(null);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run('save');
  };

  const disable = async () => {
    if (!confirm(t(($) => $.settings.disableConfirm))) return;
    try {
      show(await api.del<AgentAdminState>('/api/admin/agent'));
      setModel('');
      setOutcome(null);
    } catch (e) {
      setOutcome({ error: e });
    }
  };

  return (
    <section className="agent-settings">
      <h2>
        <Bot size={18} className="muted" /> {t(($) => $.settings.title)}
      </h2>
      <p className="muted">{t(($) => $.settings.intro)}</p>
      <p className="muted">{saved ? t(($) => $.settings.lastUpdate, { date: formatDateTime(saved.updatedAt) }) : t(($) => $.settings.notConfigured)}</p>

      <form className="form" onSubmit={submit}>
        <div className="field">
          <span>{t(($) => $.settings.kind.label)}</span>
          <div className="segmented" role="group" aria-label={t(($) => $.settings.kind.label)}>
            <button type="button" aria-pressed={kind === 'api'} className={kind === 'api' ? 'on' : ''} onClick={() => changeKind('api')}>
              {t(($) => $.settings.kind.api)}
            </button>
            <button type="button" aria-pressed={kind === 'local'} className={kind === 'local' ? 'on' : ''} onClick={() => changeKind('local')}>
              {t(($) => $.settings.kind.local)}
            </button>
          </div>
          <small className="muted">{kind === 'api' ? t(($) => $.settings.kindHelp.api) : t(($) => $.settings.kindHelp.local)}</small>
        </div>

        <label className="field">
          <span>{t(($) => $.settings.provider.label)}</span>
          <select value={preset} onChange={(e) => changePreset(e.target.value)}>
            {presetsOf(kind).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
            <option value={CUSTOM}>{t(($) => $.settings.provider.other)}</option>
          </select>
        </label>

        <label className="field">
          <span>{t(($) => $.settings.baseUrl.label)}</span>
          <input
            value={baseUrl}
            required
            inputMode="url"
            spellCheck={false}
            onChange={(e) => {
              setBaseUrl(e.target.value);
              setPreset(presetFor(kind, e.target.value.trim()));
            }}
          />
          <small className="muted">{t(($) => $.settings.baseUrl.help)}</small>
        </label>

        <label className="field">
          <span>{t(($) => $.settings.model.label)}</span>
          <input value={model} required spellCheck={false} placeholder={t(($) => $.settings.model.placeholder)} onChange={(e) => setModel(e.target.value)} />
        </label>

        <label className="field">
          <span>{t(($) => $.settings.apiKey.label)}</span>
          <PasswordInput
            value={apiKey}
            autoComplete="off"
            disabled={!state.canStoreKeys}
            placeholder={keepsKey ? '••••••••' : t(($) => $.settings.apiKey.placeholder)}
            onChange={(e) => setApiKey(e.target.value)}
          />
          <small className="muted">
            {saved?.hasKey && !removeKey
              ? t(($) => $.settings.apiKey.saved, { hint: saved.keyHint ?? '' })
              : kind === 'local'
                ? t(($) => $.settings.apiKey.optional)
                : t(($) => $.settings.apiKey.stored)}
          </small>
        </label>
        {saved?.hasKey && (
          <label className="check">
            <input type="checkbox" checked={removeKey} onChange={(e) => setRemoveKey(e.target.checked)} />
            {t(($) => $.settings.apiKey.remove)}
          </label>
        )}

        {!state.canStoreKeys && <p className="notice">{t(($) => $.settings.noSecretKey)}</p>}
        {kind === 'api' && <p className="notice">{t(($) => $.settings.privacy)}</p>}

        {outcome && 'error' in outcome && <p className="error">{errorMessage(outcome.error)}</p>}
        {outcome && 'ok' in outcome && <p className="success">{outcome.ok === 'tested' ? t(($) => $.settings.testOk) : t(($) => $.settings.saved)}</p>}

        <div className="form-actions">
          {saved && (
            <button type="button" className="btn btn-ghost agent-settings-off" onClick={() => void disable()}>
              {t(($) => $.settings.disable)}
            </button>
          )}
          <button type="button" className="btn" disabled={busy !== null || !model.trim()} onClick={() => void run('test')}>
            <PlugZap size={14} /> {busy === 'test' ? t(($) => $.settings.testing) : t(($) => $.settings.test)}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy !== null || !model.trim()}>
            {busy === 'save' ? t(($) => $.settings.saving) : t(($) => $.settings.save)}
          </button>
        </div>
      </form>
    </section>
  );
}
