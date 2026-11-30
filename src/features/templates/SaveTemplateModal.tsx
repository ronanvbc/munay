import { useState, type FormEvent } from 'react';
import { Modal } from '../../components/Modal';

/** Pide el nombre con el que guardar un proyecto o issue como plantilla del grupo. */
export function SaveTemplateModal({
  defaultName,
  kindLabel,
  onClose,
  onSave,
}: {
  defaultName: string;
  kindLabel: string;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(defaultName);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onSave(name.trim());
  };
  return (
    <Modal title="Guardar como plantilla" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Nombre de la plantilla</span>
          <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="muted">
          Copia la descripción, prioridad y etiquetas{kindLabel === 'proyecto' ? ', además de actividades, issues y secciones' : ''}. Aparecerá al crear un
          nuevo {kindLabel} en este grupo.
        </p>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
            Guardar plantilla
          </button>
        </div>
      </form>
    </Modal>
  );
}
