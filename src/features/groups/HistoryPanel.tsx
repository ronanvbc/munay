import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatDateTime, today } from '../../lib/format';
import { downloadFile, toCsv } from '../../lib/io';
import { useGroup } from '../../lib/store';
import { HistoryList } from '../../components/HistoryList';
import { Modal } from '../../components/Modal';

const GROUP_LEVEL = '__grupo';

export function HistoryPanel({ onClose }: { onClose: () => void }) {
  const { group, ws } = useGroup();
  const [project, setProject] = useState('');
  const [query, setQuery] = useState('');

  // Includes deleted projects, named by their last recorded name.
  const projects = useMemo(() => {
    const names = new Map<string, string>();
    for (const h of ws.history) if (h.projectId) names.set(h.projectId, h.projectName ?? h.projectId);
    return [...names].sort((a, b) => a[1].localeCompare(b[1]));
  }, [ws.history]);

  const q = query.trim().toLowerCase();
  const entries = ws.history.filter(
    (h) =>
      (!project || (project === GROUP_LEVEL ? h.projectId === null : h.projectId === project)) &&
      (!q || `${h.action} ${h.detail} ${h.projectName ?? ''} ${h.actorName ?? ''}`.toLowerCase().includes(q)),
  );

  const download = () => {
    const rows = [...entries].sort((a, b) => a.at - b.at).map((h) => [formatDateTime(h.at), h.actorName ?? '', h.projectName ?? 'Grupo', h.action, h.detail]);
    downloadFile(`munay-historial-${today()}.csv`, toCsv(['Fecha', 'Persona', 'Proyecto', 'Acción', 'Detalle'], rows), 'text/csv;charset=utf-8');
  };

  return (
    <Modal title={`Historial · ${group.name}`} onClose={onClose} size="wide">
      <div className="toolbar">
        <select value={project} aria-label="Filtrar por proyecto" onChange={(e) => setProject(e.target.value)}>
          <option value="">Todo ({ws.history.length})</option>
          <option value={GROUP_LEVEL}>Ajustes del grupo (estados, etiquetas)</option>
          {projects.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
              {ws.projects.some((p) => p.id === id) ? '' : ' (eliminado)'}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={query}
          placeholder="Buscar en el historial…"
          aria-label="Buscar en el historial"
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="button" className="btn" disabled={!entries.length} onClick={download}>
          <Download size={14} /> CSV
        </button>
      </div>
      <HistoryList entries={entries} showProject />
    </Modal>
  );
}
