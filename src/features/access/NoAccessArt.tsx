/**
 * Ilustración de «No tienes acceso»: una carpeta cerrada con candado. Dibujo propio en SVG (sin
 * imágenes de terceros) que toma los colores del tema.
 */
export function NoAccessArt() {
  return (
    <svg className="no-access-svg" width={260} height={200} viewBox="0 0 260 200" role="img" aria-label="Una carpeta cerrada con candado">
      <ellipse cx="130" cy="182" rx="92" ry="9" fill="var(--border)" />
      {/* Carpeta */}
      <path
        d="M44 52a10 10 0 0 1 10-10h48l14 14h90a10 10 0 0 1 10 10v96a10 10 0 0 1-10 10H54a10 10 0 0 1-10-10z"
        fill="var(--panel-2)"
        stroke="var(--border-strong)"
        strokeWidth="2"
      />
      <path d="M44 74h172v88a10 10 0 0 1-10 10H54a10 10 0 0 1-10-10z" fill="var(--panel)" stroke="var(--border-strong)" strokeWidth="2" />
      {/* Líneas de documento que asoman */}
      <rect x="64" y="94" width="70" height="6" rx="3" fill="var(--border-strong)" />
      <rect x="64" y="108" width="52" height="6" rx="3" fill="var(--border)" />
      <rect x="64" y="122" width="60" height="6" rx="3" fill="var(--border)" />
      {/* Candado */}
      <path d="M164 104v-12a20 20 0 0 1 40 0v12" fill="none" stroke="var(--text-3)" strokeWidth="7" strokeLinecap="round" />
      <rect x="152" y="102" width="64" height="52" rx="10" fill="var(--accent)" />
      <circle cx="184" cy="122" r="7" fill="var(--accent-text, #fff)" />
      <rect x="181" y="124" width="6" height="16" rx="3" fill="var(--accent-text, #fff)" />
    </svg>
  );
}
