import { ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Id } from '../../../shared/types';
import { imageUrl } from '../../lib/io';

export interface LightboxImage {
  id: Id;
  alt?: string;
}

interface Props {
  images: LightboxImage[];
  /** Imagen con la que se abre. */
  startId: Id;
  onClose: () => void;
}

/**
 * Visor de imágenes a pantalla completa: fondo oscuro, imagen ajustada a la ventana y flechas
 * para pasar entre las imágenes del mismo contenido. Esc o clic fuera cierra; clic en la imagen
 * alterna entre «ajustar a la pantalla» y «tamaño real».
 */
export function Lightbox({ images, startId, onClose }: Props) {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      images.findIndex((i) => i.id === startId),
    ),
  );
  const [actualSize, setActualSize] = useState(false);
  const count = images.length;
  const current = images[Math.min(index, count - 1)];

  const go = useCallback(
    (delta: number) => {
      setActualSize(false);
      setIndex((i) => (i + delta + count) % count);
    },
    [count],
  );

  const dialog = useRef<HTMLDialogElement>(null);

  // Un <dialog> modal propio: así queda por encima de otras ventanas modales (p. ej. «Nuevo issue»).
  useEffect(() => {
    const d = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    if (d && !d.open) d.showModal();
    return () => previous?.focus?.({ preventScroll: true });
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' && count > 1) {
        e.preventDefault();
        go(1);
      } else if (e.key === 'ArrowLeft' && count > 1) {
        e.preventDefault();
        go(-1);
      } else if (e.key === 'z' || e.key === 'Z') {
        // Lo mismo que hacer clic en la imagen, para quien usa el teclado.
        e.preventDefault();
        setActualSize((v) => !v);
      }
    };
    d.addEventListener('keydown', onKey);
    return () => d.removeEventListener('keydown', onKey);
  }, [count, go]);

  if (!current) return null;

  return createPortal(
    <dialog
      ref={dialog}
      className={`lightbox${actualSize ? ' lightbox-actual' : ''}`}
      aria-label="Visor de imágenes"
      // El visor se monta en <body>, pero React propaga sus eventos a quien lo abrió (p. ej. la
      // ventana «Nuevo issue»): se detienen aquí para que Esc o Ctrl+Enter no lleguen a ella.
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="lightbox-bar">
        <span className="lightbox-name">{current.alt || 'Imagen'}</span>
        {count > 1 && (
          <span className="lightbox-count">
            {index + 1} / {count}
          </span>
        )}
        <a className="lightbox-btn" href={imageUrl(current.id)} target="_blank" rel="noopener noreferrer" title="Abrir el original en otra pestaña">
          <ExternalLink size={17} />
        </a>
        <button type="button" className="lightbox-btn" onClick={onClose} title="Cerrar (Esc)" aria-label="Cerrar">
          <X size={19} />
        </button>
      </div>
      <div
        className="lightbox-stage"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: con el teclado se usa la tecla Z (ver onKey arriba). */}
        <img
          key={current.id}
          src={imageUrl(current.id)}
          alt={current.alt ?? ''}
          title={actualSize ? 'Ajustar a la pantalla (Z)' : 'Ver a tamaño real (Z)'}
          onClick={() => setActualSize((v) => !v)}
        />
      </div>
      {count > 1 && (
        <>
          <button type="button" className="lightbox-nav lightbox-prev" onClick={() => go(-1)} aria-label="Imagen anterior">
            <ChevronLeft size={26} />
          </button>
          <button type="button" className="lightbox-nav lightbox-next" onClick={() => go(1)} aria-label="Imagen siguiente">
            <ChevronRight size={26} />
          </button>
        </>
      )}
    </dialog>,
    document.body,
  );
}
