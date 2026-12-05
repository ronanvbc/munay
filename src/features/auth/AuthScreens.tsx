import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { User } from '../../../shared/types';
import { api, errorMessage } from '../../lib/api';
import { chooseLanguageBeforeLogin } from '../../lib/language';
import { LanguageSelect } from '../../components/LanguageSelect';
import { PasswordInput } from '../../components/PasswordInput';

function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const { t } = useTranslation();
  const appName = t(($) => $.appName);
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="brand-mark brand-mark-lg">{appName.charAt(0)}</span>
          <span>{appName}</span>
        </div>
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>
        {children}
      </div>
      <LanguageSelect className="lang-corner" onChange={chooseLanguageBeforeLogin} />
    </main>
  );
}

export function LoginScreen({ onDone }: { onDone: (u: User) => void }) {
  const { t } = useTranslation('auth');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone((await api.post<{ user: User }>('/api/login', { username, password })).user);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title={t(($) => $.login.title)} subtitle={t(($) => $.login.subtitle)}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>{t(($) => $.login.username)}</span>
          <input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </label>
        <label className="field">
          <span>{t(($) => $.login.password)}</span>
          <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {/* Se guarda el error, no su texto: así se traduce de nuevo si la persona cambia de idioma. */}
        {error !== null && <p className="error">{errorMessage(error)}</p>}
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? t(($) => $.login.submitting) : t(($) => $.login.submit)}
        </button>
        <p className="muted auth-foot">{t(($) => $.login.noAccount)}</p>
      </form>
    </AuthCard>
  );
}

export function SetupScreen({ onDone }: { onDone: (u: User) => void }) {
  const { t } = useTranslation('auth');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone((await api.post<{ user: User }>('/api/setup', { name, username, password })).user);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title={t(($) => $.setup.title)} subtitle={t(($) => $.setup.subtitle)}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>{t(($) => $.setup.name)}</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label className="field">
          <span>{t(($) => $.setup.username)}</span>
          <input
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            pattern="[A-Za-z0-9._\-]{3,32}"
            title={t(($) => $.setup.usernameRule)}
          />
        </label>
        <label className="field">
          <span>{t(($) => $.setup.password)}</span>
          <PasswordInput autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error !== null && <p className="error">{errorMessage(error)}</p>}
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? t(($) => $.setup.submitting) : t(($) => $.setup.submit)}
        </button>
      </form>
    </AuthCard>
  );
}
