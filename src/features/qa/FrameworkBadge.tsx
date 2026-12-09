import { useTranslation } from 'react-i18next';
import type { QaFramework } from '../../../shared/qa';

/** Nombre del framework con su color (el color sale de la hoja de estilos, no del código). */
export function FrameworkBadge({ framework }: { framework: QaFramework }) {
  const { t } = useTranslation('qa');
  return <span className={`qa-fw qa-fw-${framework}`}>{t(($) => $.framework[framework])}</span>;
}
