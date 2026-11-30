import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '../../lib/api';
import { useStore } from '../../lib/store';
import { Modal } from '../../components/Modal';
import { PasswordInput } from '../../components/PasswordInput';

const SHORTCUTS: [string, string][] = [
  ['Ctrl K  ·  /', 'Buscar o ejecutar un comando'],
  ['I', 'Nuevo issue'],
  ['C', 'Nuevo proyecto'],
  ['G  luego  I', 'Ir a Inbox'],
  ['G  luego  M', 'Ir a Mis tareas'],
  ['G  luego  P', 'Ir a Proyectos'],
  ['G  luego  V', 'Ir a Vistas'],
  ['G  luego  E', 'Ir a Miembros (equipo)'],
  ['?', 'Mostrar esta ayuda'],
  ['Ctrl Enter', 'Enviar comentario'],
  ['@', 'Mencionar a alguien en un comentario'],
  ['Esc', 'Cerrar ventana o cancelar edición'],
];

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Atajos de teclado" onClose={onClose}>
      <dl className="shortcuts">
        {SHORTCUTS.map(([keys, what]) => (
          <div key={keys} className="shortcut">
            <dt>
              {keys.split('  ').map((k) =>
                k === 'luego' || k === '·' ? (
                  <span key={k} className="muted">
                    {' '}
                    {k}{' '}
                  </span>
                ) : (
                  <kbd key={k}>{k}</kbd>
                ),
              )}
            </dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

export function ProfileModal({ onClose }: { onClose: () => void }) {
  const { me, reload } = useStore();
  const [name, setName] = useState(me.name);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(null);
    try {
      await api.patch('/api/me', { ...(name.trim() !== me.name ? { name } : {}), ...(next ? { currentPassword: current, newPassword: next } : {}) });
      await reload();
      setCurrent('');
      setNext('');
      setDone('Cambios guardados.');
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Modal title="Mi perfil" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Nombre visible</span>
          <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="muted">Usuario: @{me.username}. Otros pueden mencionarte con ese nombre.</p>
        <fieldset className="field">
          <legend>Cambiar contraseña</legend>
          <PasswordInput placeholder="Contraseña actual" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          <PasswordInput
            placeholder="Nueva contraseña (mín. 8)"
            autoComplete="new-password"
            minLength={8}
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </fieldset>
        {error && <p className="error">{error}</p>}
        {done && <p className="success">{done}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cerrar
          </button>
          <button type="submit" className="btn btn-primary">
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}
