import { useState, type FormEvent } from 'react';
import { Modal } from './Modal';

/** Pide el nombre con el que guardar los filtros y el diseño actuales como vista personal. */
export function SaveViewModal({ onClose, onSave }: { onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onSave(name.trim());
  };
  return (
    <Modal title="Guardar vista" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Nombre de la vista</span>
          <input data-autofocus value={name} placeholder="Ej.: Urgentes de mi equipo" onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="muted">Guarda los filtros y el diseño actuales. Aparecerá en la barra lateral, solo para ti.</p>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}
