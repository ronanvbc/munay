import { flushSync } from 'react-dom';

export type Theme = 'dark' | 'light';

/** Punto desde el que nace la «ola»: normalmente donde se hizo clic. */
export interface Origin {
  x: number;
  y: number;
}

const DURATION_MS = 700;

/** Centro de la pantalla: para cambios hechos con teclado o desde la paleta de comandos. */
const centre = (): Origin => ({ x: window.innerWidth / 2, y: window.innerHeight / 2 });

export const originOf = (e?: { clientX: number; clientY: number } | null): Origin | undefined =>
  e && (e.clientX || e.clientY) ? { x: e.clientX, y: e.clientY } : undefined;

/**
 * Cambia el tema con una ola circular que nace en `origin` y cubre toda la ventana.
 *
 * El navegador toma una foto de la página con el tema actual, aplica el nuevo tema y muestra la
 * página nueva recortada por un círculo que crece hasta alcanzar la esquina más lejana. Sin
 * soporte de View Transitions (o con «reducir movimiento» activado) el cambio es inmediato.
 */
export function switchTheme(apply: () => void, origin: Origin = centre()) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduced) {
    apply();
    return;
  }

  // Radio para cubrir hasta la esquina más lejana del punto de origen.
  const radius = Math.hypot(Math.max(origin.x, window.innerWidth - origin.x), Math.max(origin.y, window.innerHeight - origin.y));

  const root = document.documentElement;
  root.classList.add('theme-wave');
  const transition = document.startViewTransition(() => {
    // React debe pintar el nuevo tema dentro de la transición, no en el siguiente fotograma.
    flushSync(apply);
  });

  void transition.ready
    .then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${origin.x}px ${origin.y}px)`, `circle(${radius}px at ${origin.x}px ${origin.y}px)`] },
        { duration: DURATION_MS, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    })
    .catch(() => undefined);
  void transition.finished.finally(() => root.classList.remove('theme-wave'));
}
