import { Download, File, FileArchive, FileCode, FileSpreadsheet, FileText, Mail, Presentation, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Id } from '../../../shared/types';
import { api } from '../../lib/api';
import { fileExtension } from '../../lib/markdown';

const fileUrl = (id: Id, download = false) => `/api/files/${encodeURIComponent(id)}${download ? '?descargar=1' : ''}`;

const ICONS: [string[], typeof File, string][] = [
  [['pdf'], FileText, 'file-pdf'],
  [['doc', 'docx', 'odt', 'txt', 'md'], FileText, 'file-doc'],
  [['xls', 'xlsx', 'ods', 'csv'], FileSpreadsheet, 'file-sheet'],
  [['ppt', 'pptx'], Presentation, 'file-slides'],
  [['zip', 'rar', '7z'], FileArchive, 'file-archive'],
  [['json', 'xml', 'sql', 'log'], FileCode, 'file-code'],
  [['eml', 'msg'], Mail, 'file-mail'],
];

const iconFor = (ext: string) => ICONS.find(([exts]) => exts.includes(ext)) ?? [[], File, 'file-other'];

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const sizes = new Map<Id, Promise<number | null>>();
/** Tamaño del archivo (se pide una vez por archivo y se recuerda). */
function useFileSize(id: Id) {
  const [size, setSize] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    if (!sizes.has(id))
      sizes.set(
        id,
        api
          .get<{ size: number }>(`/api/files/${encodeURIComponent(id)}/info`)
          .then((r) => r.size)
          .catch(() => null),
      );
    void sizes.get(id)!.then((s) => alive && setSize(s));
    return () => {
      alive = false;
    };
  }, [id]);
  return size;
}

/**
 * Un archivo adjunto: icono según el tipo, nombre con su extensión y tamaño. El PDF se abre en
 * otra pestaña; el resto se descarga.
 */
export function FileCard({ id, name, onRemove }: { id: Id; name: string; onRemove?: () => void }) {
  const ext = fileExtension(name);
  const [, Icon, tone] = iconFor(ext);
  const size = useFileSize(id);
  const opens = ext === 'pdf';
  const base = ext ? name.slice(0, -(ext.length + 1)) : name;

  return (
    <span className={`file-card ${tone}`}>
      <a
        className="file-card-main"
        href={fileUrl(id, !opens)}
        {...(opens ? { target: '_blank', rel: 'noopener noreferrer' } : { download: name })}
        title={opens ? `Abrir ${name}` : `Descargar ${name}`}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="file-card-icon">
          <Icon size={18} />
        </span>
        <span className="file-card-text">
          <span className="file-card-name">
            {base}
            {ext && <span className="file-card-ext">.{ext}</span>}
          </span>
          <span className="file-card-meta">
            {ext ? ext.toUpperCase() : 'Archivo'}
            {size !== null && ` · ${formatBytes(size)}`}
          </span>
        </span>
      </a>
      <a
        className="file-card-action"
        href={fileUrl(id, true)}
        download={name}
        title="Descargar"
        aria-label={`Descargar ${name}`}
        onClick={(e) => e.stopPropagation()}
      >
        <Download size={15} />
      </a>
      {onRemove && (
        <button
          type="button"
          className="file-card-action"
          title="Quitar adjunto"
          aria-label={`Quitar ${name}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onRemove}
        >
          <X size={15} />
        </button>
      )}
    </span>
  );
}
