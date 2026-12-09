import { useTranslation } from 'react-i18next';
import type { SkipReason } from '../../../shared/qaRun';

/** Texto corto de por qué un escenario no corre («Solo en fondomutuo (@env)»). */
export function useSkipText() {
  const { t } = useTranslation('qa');
  return (reason: SkipReason): string => {
    switch (reason.kind) {
      case 'notInRunner':
        return t(($) => $.run.skip.notInRunner);
      case 'folderEnv':
        return t(($) => $.run.skip.folderEnv, { envs: reason.envs.join(', ') });
      case 'ignored':
        return t(($) => $.run.skip.ignored);
      case 'envTag':
        return t(($) => $.run.skip.envTag, { envs: reason.envs.join(', ') });
      case 'envNotTag':
        return t(($) => $.run.skip.envNotTag, { envs: reason.envs.join(', ') });
      case 'tags':
        return t(($) => $.run.skip.tags, { filter: reason.filter.join(' ') });
    }
  };
}
