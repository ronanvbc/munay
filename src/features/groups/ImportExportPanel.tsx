import { useState } from 'react';
import { buildExport, collectImageIds, ImportError, planImport, type ImportPlan } from '../../../shared/importExport';
import type { Id, Workspace } from '../../../shared/types';
import { api, errorMessage } from '../../lib/api';
import { newId, slugify, today } from '../../lib/format';
import { downloadJson, exportImages } from '../../lib/io';
import { useGroup, useStore } from '../../lib/store';
import { Modal } from '../../components/Modal';

export function ImportExportPanel({ onClose }: { onClose: () => void }) {
  const { group, ws } = useGroup();
  const { peopleOf, replaceWorkspace } = useStore();
  const [selected, setSelected] = useState<Set<Id>>(() => new Set(ws.projects.map((p) => p.id)));
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ plan: ImportPlan; raw: unknown; fileName: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const toggle = (id: Id) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const exportSelected = async () => {
    setBusy(true);
    setError(null);
    try {
      const projects = ws.projects.filter((p) => selected.has(p.id));
      const everything = projects.length === ws.projects.length;
      const images = await exportImages(collectImageIds(projects));
      const file = buildExport(ws, everything ? null : [...selected], images, new Date());
      downloadJson(`munay-${slugify(group.name)}-${today()}.json`, file);
      setMessage(`Exportado(s) ${projects.length} proyecto(s) con ${Object.keys(file.images).length} imagen(es).`);
    } catch (e) {
      setError(`No se pudo exportar: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const readFile = async (file: File) => {
    setError(null);
    setMessage(null);
    setPending(null);
    try {
      const raw: unknown = JSON.parse(await file.text());
      // Preview only; the server validates and imports the file again with its own ids.
      const people = new Set(peopleOf(group).map((u) => u.id));
      setPending({ plan: planImport(raw, ws, newId, Date.now(), people), raw, fileName: file.name });
    } catch (e) {
      setError(e instanceof ImportError ? e.message : 'El archivo no es un JSON válido.');
    }
  };

  const confirmImport = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const res = await api.post<{ workspace: Workspace; imported: number; images: number }>(`/api/groups/${group.id}/import`, {
        file: pending.raw,
        source: pending.fileName,
      });
      replaceWorkspace(group.id, res.workspace);
      setMessage(`Importado(s) ${res.imported} proyecto(s) y ${res.images} imagen(es) desde ${pending.fileName}.`);
      setPending(null);
    } catch (e) {
      setError(`No se pudo importar: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const plan = pending?.plan;
  const allSelected = ws.projects.length > 0 && selected.size === ws.projects.length;

  return (
    <Modal title={`Importar y exportar · ${group.name}`} onClose={onClose} size="wide">
      <div className="transfer">
        <section className="transfer-col">
          <h3>Exportar</h3>
          <p className="muted">JSON con proyectos, actividades, issues, comentarios, secciones, historial e imágenes.</p>
          {ws.projects.length === 0 ? (
            <p className="empty">No hay proyectos para exportar.</p>
          ) : (
            <>
              <label className="check">
                <input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(ws.projects.map((p) => p.id)))} />
                Todo el grupo (incluye estados, etiquetas e historial)
              </label>
              <ul className="check-list">
                {ws.projects.map((p) => (
                  <li key={p.id}>
                    <label className="check">
                      <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} />
                      {p.name}
                    </label>
                  </li>
                ))}
              </ul>
              <button type="button" className="btn btn-primary" disabled={busy || selected.size === 0} onClick={exportSelected}>
                Exportar {selected.size} proyecto(s)
              </button>
            </>
          )}
        </section>
        <section className="transfer-col">
          <h3>Importar a «{group.name}»</h3>
          <p className="muted">
            Añade proyectos desde un archivo de Munay sin reemplazar nada. Estados y etiquetas con el mismo nombre se reutilizan; los responsables que no son de
            este grupo se quitan.
          </p>
          <input
            type="file"
            accept="application/json,.json"
            aria-label="Archivo a importar"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void readFile(file);
              e.target.value = '';
            }}
          />
          {plan && (
            <div className="import-preview">
              <strong>{pending.fileName}</strong>
              <ul>
                <li>{plan.projects.length} proyecto(s)</li>
                <li>{plan.projects.reduce((n, p) => n + p.activities.length, 0)} actividad(es)</li>
                <li>{plan.projects.reduce((n, p) => n + p.issues.length, 0)} issue(s)</li>
                <li>{plan.projects.reduce((n, p) => n + p.comments.length, 0)} comentario(s)</li>
                <li>{plan.images.length} imagen(es)</li>
                <li>{plan.history.length} entrada(s) de historial</li>
                <li>{plan.newStates.length ? `Estados nuevos: ${plan.newStates.map((s) => s.name).join(', ')}` : 'Sin estados nuevos'}</li>
                <li>{plan.newLabels.length ? `Etiquetas nuevas: ${plan.newLabels.map((l) => l.name).join(', ')}` : 'Sin etiquetas nuevas'}</li>
              </ul>
              <div className="form-actions">
                <button type="button" className="btn" onClick={() => setPending(null)}>
                  Cancelar
                </button>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={confirmImport}>
                  {busy ? 'Importando…' : 'Importar'}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
      {error && <p className="error">{error}</p>}
      {message && <p className="success">{message}</p>}
    </Modal>
  );
}
