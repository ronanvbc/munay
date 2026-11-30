import { useState, type FormEvent, type ReactNode } from 'react';
import type { User } from '../../../shared/types';
import { api, errorMessage } from '../../lib/api';
import { PasswordInput } from '../../components/PasswordInput';

function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="brand-mark brand-mark-lg">M</span>
          <span>Munay</span>
        </div>
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>
        {children}
      </div>
    </main>
  );
}

export function LoginScreen({ onDone }: { onDone: (u: User) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone((await api.post<{ user: User }>('/api/login', { username, password })).user);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Inicia sesión" subtitle="Accede a los proyectos de tus grupos.">
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Usuario</span>
          <input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </label>
        <label className="field">
          <span>Contraseña</span>
          <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
        <p className="muted auth-foot">¿No tienes cuenta? Pídesela a un administrador.</p>
      </form>
    </AuthCard>
  );
}

export function SetupScreen({ onDone }: { onDone: (u: User) => void }) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone((await api.post<{ user: User }>('/api/setup', { name, username, password })).user);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Configura Munay" subtitle="Crea la cuenta de administrador. Después podrás crear grupos y añadir personas.">
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Tu nombre</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label className="field">
          <span>Usuario</span>
          <input
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            pattern="[A-Za-z0-9._\-]{3,32}"
            title="3-32 letras, números, punto, guion o guion bajo"
          />
        </label>
        <label className="field">
          <span>Contraseña (mín. 8 caracteres)</span>
          <PasswordInput autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Creando…' : 'Crear administrador'}
        </button>
      </form>
    </AuthCard>
  );
}
