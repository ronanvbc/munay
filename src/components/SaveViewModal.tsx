import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from './Modal';

/** Pide el nombre con el que guardar los filtros y el diseño actuales como vista personal. */
export function SaveViewModal({ onClose, onSave }: { onClose: () => void; onSave: (name: string) => void }) {
  const { t } = useTranslation(['components', 'common']);
  const [name, setName] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onSave(name.trim());
  };
  return (
    <Modal title={t(($) => $.saveView.title)} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>{t(($) => $.saveView.name)}</span>
          <input data-autofocus value={name} placeholder={t(($) => $.saveView.placeholder)} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="muted">{t(($) => $.saveView.help)}</p>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            {t(($) => $.common.actions.cancel)}
          </button>
          <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
            {t(($) => $.common.actions.save)}
          </button>
        </div>
      </form>
    </Modal>
  );
}
