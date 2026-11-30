import type { ReactNode } from 'react';

/** Cabecera común de las páginas: título con icono a la izquierda y acciones a la derecha. */
export function PageHeader({ title, icon, children }: { title: ReactNode; icon?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-header">
      <div className="page-title">
        {icon}
        <h1>{title}</h1>
      </div>
      <div className="page-actions">{children}</div>
    </header>
  );
}
