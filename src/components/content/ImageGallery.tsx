import { ImagePlus, X } from 'lucide-react';
import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import type { ImageTarget } from '../../../shared/logic';
import type { Id } from '../../../shared/types';
import { api, errorMessage } from '../../lib/api';
import { imageUrl } from '../../lib/io';
import { useGroup } from '../../lib/store';
import { Lightbox } from './Lightbox';

const MAX_BYTES = 15 * 1024 * 1024;
const TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp'];

interface Props {
  projectId: Id;
  target: ImageTarget;
  imageIds: Id[];
  /** Content of the module; images pasted or dropped anywhere inside it are attached. */
  children?: ReactNode;
}

const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');

export function ImageGallery({ projectId, target, imageIds, children }: Props) {
  const { group, dispatch } = useGroup();
  const input = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [viewing, setViewing] = useState<Id | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(0);

  const addFiles = async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith('image/'));
    if (!images.length) return;
    const accepted = images.filter((f) => f.size <= MAX_BYTES && TYPES.includes(f.type));
    const skipped = images.length - accepted.length;
    setError(skipped ? `Se omitieron ${skipped} imagen(es): máximo 15 MB en PNG, JPEG, GIF, WebP, AVIF o BMP.` : null);
    if (!accepted.length) return;
    setUploading((n) => n + accepted.length);
    const ids: Id[] = [];
    for (const file of accepted) {
      try {
        const { id } = await api.post<{ id: Id }>(`/api/groups/${group.id}/images`, file, {
          'content-type': file.type,
          'x-file-name': encodeURIComponent(file.name || 'imagen-pegada.png'),
        });
        ids.push(id);
      } catch (e) {
        setError(`No se pudo subir «${file.name}»: ${errorMessage(e)}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (ids.length) dispatch({ type: 'images/add', projectId, target, imageIds: ids });
  };

  return (
    <div
      className={`gallery${dragOver ? ' gallery-over' : ''}`}
      onPaste={(e) => {
        const files = [...e.clipboardData.files];
        if (!files.some((f) => f.type.startsWith('image/'))) return;
        e.preventDefault();
        void addFiles(files);
      }}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setDragOver(false);
        void addFiles([...e.dataTransfer.files]);
      }}
    >
      {children}
      {(imageIds.length > 0 || uploading > 0) && (
        <ul className="thumbs">
          {imageIds.map((id) => (
            <li key={id} className="thumb-item">
              <button type="button" className="thumb" onClick={() => setViewing(id)} aria-label="Ampliar imagen" title="Clic para ampliar">
                <img src={imageUrl(id)} alt="" loading="lazy" />
              </button>
              <button
                type="button"
                className="thumb-remove"
                aria-label="Quitar imagen"
                onClick={() => {
                  if (confirm('¿Quitar esta imagen?')) dispatch({ type: 'images/remove', projectId, target, imageId: id });
                }}
              >
                <X size={12} />
              </button>
            </li>
          ))}
          {Array.from({ length: uploading }, (_, i) => (
            <li key={`up-${i}`} className="thumb-item">
              <span className="thumb thumb-loading">Subiendo…</span>
            </li>
          ))}
        </ul>
      )}
      <div className="gallery-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => input.current?.click()}>
          <ImagePlus size={14} /> Imagen
        </button>
        <span className="hint">o pégala / arrástrala aquí</span>
        <input
          ref={input}
          type="file"
          accept={TYPES.join(',')}
          multiple
          hidden
          onChange={(e) => {
            void addFiles([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </div>
      {error && <p className="error">{error}</p>}
      {viewing && <Lightbox images={imageIds.map((id) => ({ id }))} startId={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
