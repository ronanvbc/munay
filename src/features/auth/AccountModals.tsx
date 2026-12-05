import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type esAuth from '../../locales/es/auth.json';
import { api, errorMessage } from '../../lib/api';
import { useStore } from '../../lib/store';
import { Modal } from '../../components/Modal';
import { PasswordInput } from '../../components/PasswordInput';

type ShortcutText = keyof (typeof esAuth)['shortcuts']['items'];

/**
 * Atajos de teclado. Las teclas son las mismas en cualquier idioma (están impresas en el teclado);
 * `then` = una tecla después de otra, `or` = cualquiera de ellas.
 */
const SHORTCUTS: { keys: string[]; join?: 'then' | 'or'; text: ShortcutText }[] = [
  { keys: ['Ctrl K', '/'], join: 'or', text: 'search' },
  { keys: ['I'], text: 'newIssue' },
  { keys: ['C'], text: 'newProject' },
  { keys: ['G', 'I'], join: 'then', text: 'goInbox' },
  { keys: ['G', 'M'], join: 'then', text: 'goMyTasks' },
  { keys: ['G', 'P'], join: 'then', text: 'goProjects' },
  { keys: ['G', 'V'], join: 'then', text: 'goViews' },
  { keys: ['G', 'E'], join: 'then', text: 'goMembers' },
  { keys: ['?'], text: 'help' },
  { keys: ['Ctrl Enter'], text: 'sendComment' },
  { keys: ['@'], text: 'mention' },
  { keys: ['Esc'], text: 'escape' },
];

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('auth');
  return (
    <Modal title={t(($) => $.shortcuts.title)} onClose={onClose}>
      <dl className="shortcuts">
        {SHORTCUTS.map(({ keys, join, text }) => (
          <div key={text} className="shortcut">
            <dt>
              {keys.map((key, i) => (
                <span key={key}>
                  {i > 0 && join && <span className="muted"> {join === 'then' ? t(($) => $.shortcuts.then) : t(($) => $.shortcuts.or)} </span>}
                  <kbd>{key}</kbd>
                </span>
              ))}
            </dt>
            <dd>{t(($) => $.shortcuts.items[text])}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

export function ProfileModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('auth');
  const { t: tc } = useTranslation();
  const { me, reload } = useStore();
  const [name, setName] = useState(me.name);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(false);
    try {
      await api.patch('/api/me', { ...(name.trim() !== me.name ? { name } : {}), ...(next ? { currentPassword: current, newPassword: next } : {}) });
      await reload();
      setCurrent('');
      setNext('');
      setDone(true);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <Modal title={t(($) => $.profile.title)} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>{t(($) => $.profile.displayName)}</span>
          <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="muted">{t(($) => $.profile.usernameNote, { username: me.username })}</p>
        <fieldset className="field">
          <legend>{t(($) => $.profile.changePassword)}</legend>
          <PasswordInput
            placeholder={t(($) => $.profile.currentPassword)}
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
          <PasswordInput
            placeholder={t(($) => $.profile.newPassword)}
            autoComplete="new-password"
            minLength={8}
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </fieldset>
        {error !== null && <p className="error">{errorMessage(error)}</p>}
        {done && <p className="success">{t(($) => $.profile.saved)}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            {tc(($) => $.actions.close)}
          </button>
          <button type="submit" className="btn btn-primary">
            {tc(($) => $.actions.save)}
          </button>
        </div>
      </form>
    </Modal>
  );
}
