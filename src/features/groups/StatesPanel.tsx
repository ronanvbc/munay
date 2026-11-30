import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { PALETTE } from '../../../shared/logic';
import type { Id, ProjectState } from '../../../shared/types';
import { newId } from '../../lib/format';
import { useGroup } from '../../lib/store';
import { ColorPicker, EditableText } from '../../components/Editable';
import { Modal } from '../../components/Modal';
import { StateDot } from '../../components/ui';

export function StatesPanel({ onClose }: { onClose: () => void }) {
  const { group, ws, dispatch } = useGroup();
  const [name, setName] = useState('');
  const [color, setColor] = useState(PALETTE[1]);
  const [deleting, setDeleting] = useState<ProjectState | null>(null);

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    dispatch({ type: 'state/add', id: newId(), name, color });
    setName('');
  };

  return (
    <Modal title={`Estados · ${group.name}`} onClose={onClose} size="wide">
      <p className="muted">Cada estado es una columna del tablero de este grupo. Los cambios se ven al instante para todo el grupo.</p>
      <ol className="settings-list">
        {ws.states.map((s, i) => {
          const count = ws.projects.filter((p) => p.stateId === s.id).length;
          return (
            <li key={s.id} className="settings-row">
              <StateDot color={s.color} />
              <EditableText
                className="settings-name"
                value={s.name}
                label={`Nombre del estado ${s.name}`}
                onCommit={(v) => dispatch({ type: 'state/update', stateId: s.id, patch: { name: v } })}
              />
              <ColorPicker
                value={s.color}
                label={`Color del estado ${s.name}`}
                onChange={(c) => dispatch({ type: 'state/update', stateId: s.id, patch: { color: c } })}
              />
              <span className="muted settings-count">{count} proyecto(s)</span>
              <div className="settings-actions">
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  aria-label={`Subir ${s.name}`}
                  disabled={i === 0}
                  onClick={() => dispatch({ type: 'state/reorder', stateId: s.id, toIndex: i - 1 })}
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  aria-label={`Bajar ${s.name}`}
                  disabled={i === ws.states.length - 1}
                  onClick={() => dispatch({ type: 'state/reorder', stateId: s.id, toIndex: i + 1 })}
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn-sm danger"
                  aria-label={`Eliminar ${s.name}`}
                  disabled={ws.states.length === 1}
                  onClick={() => setDeleting(s)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <form className="settings-add" onSubmit={add}>
        <input value={name} placeholder="Nuevo estado…" aria-label="Nombre del nuevo estado" onChange={(e) => setName(e.target.value)} />
        <ColorPicker value={color} label="Color del nuevo estado" onChange={setColor} />
        <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
          Añadir estado
        </button>
      </form>
      {deleting && (
        <DeleteStateModal
          state={deleting}
          onClose={() => setDeleting(null)}
          onConfirm={(moveTo) => {
            dispatch({ type: 'state/delete', stateId: deleting.id, moveToStateId: moveTo });
            setDeleting(null);
          }}
        />
      )}
    </Modal>
  );
}

function DeleteStateModal({ state, onClose, onConfirm }: { state: ProjectState; onClose: () => void; onConfirm: (moveTo: Id) => void }) {
  const { ws } = useGroup();
  const others = ws.states.filter((s) => s.id !== state.id);
  const [moveTo, setMoveTo] = useState(others[0]?.id ?? '');
  const count = ws.projects.filter((p) => p.stateId === state.id).length;
  return (
    <Modal title={`Eliminar «${state.name}»`} onClose={onClose}>
      <div className="form">
        <label className="field">
          <span>{count ? `Mover sus ${count} proyecto(s) a` : 'Estado de destino'}</span>
          <select value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
            {others.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-danger" disabled={!moveTo} onClick={() => onConfirm(moveTo)}>
            Eliminar estado
          </button>
        </div>
      </div>
    </Modal>
  );
}
