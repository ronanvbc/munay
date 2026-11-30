import { Check, Home, Send } from 'lucide-react';
import { useState } from 'react';
import { can } from '../../../shared/permissions';
import { api, errorMessage } from '../../lib/api';
import type { Route } from '../../lib/router';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { NoAccessArt } from './NoAccessArt';

type Denied = Extract<Route, { page: 'sin-acceso' }>;

const WHAT: Record<Denied['what'], string> = {
  grupo: 'este grupo',
  proyecto: 'este proyecto',
  issue: 'esta issue',
  vista: 'esta vista',
  pagina: 'esta página',
};

/**
 * Se muestra cuando la dirección no corresponde a nada que puedas ver. A propósito no distingue
 * «no existe» de «no tienes permiso»: así un enlace no sirve para averiguar qué hay en otros grupos.
 * Se abre sola en cuanto un administrador te da acceso (los datos llegan en vivo).
 */
export function NoAccessPage({ route }: { route: Denied }) {
  const { me } = useStore();
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const what = WHAT[route.what];
  // Una vista es personal y una página desconocida no tiene a quién pedírsela; un administrador ya lo ve todo.
  const canRequest = route.what !== 'vista' && route.what !== 'pagina' && !can(me, 'admin.console');

  const send = async () => {
    setState('sending');
    setError(null);
    try {
      await api.post('/api/access-requests', { path: route.path, message });
      setState('sent');
    } catch (e) {
      setError(errorMessage(e));
      setState('idle');
    }
  };

  return (
    <div className="page">
      <div className="no-access">
        <div className="no-access-art">
          <NoAccessArt />
        </div>
        <h1>No tienes acceso a {what}</h1>
        <p className="muted">
          {route.what === 'pagina'
            ? 'La dirección no corresponde a ninguna página de Munay.'
            : 'Puede pertenecer a un grupo o a un proyecto del que no formas parte, o ya no existir. Si lo necesitas, pide acceso.'}
        </p>
        <code className="no-access-path" title="Dirección solicitada">
          {route.path}
        </code>

        {canRequest && state !== 'sent' && (
          <div className="no-access-request">
            <label className="field">
              <span>¿Por qué necesitas acceso? (opcional)</span>
              <textarea
                rows={2}
                maxLength={500}
                value={message}
                placeholder="Ej.: me asignaron una tarea de este proyecto"
                onChange={(e) => setMessage(e.target.value)}
              />
            </label>
            <button type="button" className="btn btn-primary" onClick={() => void send()} disabled={state === 'sending'}>
              <Send size={14} /> {state === 'sending' ? 'Enviando…' : 'Solicitar acceso'}
            </button>
          </div>
        )}
        {state === 'sent' && (
          <p className="no-access-sent" role="status">
            <Check size={16} /> Solicitud enviada a los administradores. Esta página se abrirá sola cuando te den acceso.
          </p>
        )}
        {error && <p className="error">{error}</p>}

        <a className="btn btn-ghost" href={href({ page: 'inbox' })}>
          <Home size={14} /> Volver al inicio
        </a>
      </div>
    </div>
  );
}
