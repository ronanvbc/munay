import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { PALETTE } from '../../../shared/logic';
import { newId } from '../../lib/format';
import { useGroup } from '../../lib/store';
import { ColorPicker, EditableText } from '../../components/Editable';
import { Modal } from '../../components/Modal';

export function LabelsPanel({ onClose }: { onClose: () => void }) {
  const { group, ws, dispatch } = useGroup();
  const [name, setName] = useState('');
  const [color, setColor] = useState(PALETTE[2]);
  const usage = (id: string) =>
    ws.projects.filter((p) => p.labelIds.includes(id)).length + ws.projects.flatMap((p) => p.issues).filter((i) => i.labelIds.includes(id)).length;

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    dispatch({ type: 'label/add', id: newId(), name, color });
    setName('');
  };

  return (
    <Modal title={`Etiquetas · ${group.name}`} onClose={onClose} size="wide">
      <p className="muted">Las etiquetas clasifican proyectos e issues y sirven para filtrar y guardar vistas.</p>
      <ul className="settings-list">
        {ws.labels.map((l) => (
          <li key={l.id} className="settings-row">
            <span className="dot dot-lg" style={{ background: l.color }} aria-hidden />
            <EditableText
              className="settings-name"
              value={l.name}
              label={`Nombre de la etiqueta ${l.name}`}
              onCommit={(v) => dispatch({ type: 'label/update', labelId: l.id, patch: { name: v } })}
            />
            <ColorPicker
              value={l.color}
              label={`Color de ${l.name}`}
              onChange={(c) => dispatch({ type: 'label/update', labelId: l.id, patch: { color: c } })}
            />
            <span className="muted settings-count">{usage(l.id)} uso(s)</span>
            <div className="settings-actions">
              <button
                type="button"
                className="icon-btn icon-btn-sm danger"
                aria-label={`Eliminar ${l.name}`}
                onClick={() =>
                  confirm(`¿Eliminar la etiqueta «${l.name}»? Se quitará de proyectos e issues.`) && dispatch({ type: 'label/delete', labelId: l.id })
                }
              >
                <Trash2 size={14} />
              </button>
            </div>
          </li>
        ))}
        {ws.labels.length === 0 && <li className="empty">Sin etiquetas.</li>}
      </ul>
      <form className="settings-add" onSubmit={add}>
        <input value={name} placeholder="Nueva etiqueta…" aria-label="Nombre de la nueva etiqueta" onChange={(e) => setName(e.target.value)} />
        <ColorPicker value={color} label="Color de la nueva etiqueta" onChange={setColor} />
        <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
          Añadir etiqueta
        </button>
      </form>
    </Modal>
  );
}
