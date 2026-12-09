import { ChevronRight, ExternalLink, FlaskConical, GitBranch, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { canManageQaRepo, qaCloneCommand } from '../../../shared/qa';
import type { Id } from '../../../shared/types';
import { Markdown } from '../../components/content/RichText';
import { GroupBadge } from '../../components/GroupBadge';
import { EmptyState } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { href, navigate } from '../../lib/router';
import { useStore } from '../../lib/store';
import { CopyCommand } from './CopyCommand';
import { FrameworkBadge } from './FrameworkBadge';
import { LocalCopyPanel } from './LocalCopyPanel';
import { QaRepoModal } from './QaRepoModal';

/** Un repositorio: sus datos, cómo clonarlo, cómo prepararlo y (fase 2) la copia local de quien mira. */
export function QaRepoPage({ repoId }: { repoId: Id }) {
  const { t } = useTranslation(['qa', 'app']);
  const { data, me, user, deleteQaRepo, setError } = useStore();
  const [editing, setEditing] = useState(false);
  const repo = data.qaRepos.find((r) => r.id === repoId);

  if (!repo) return <EmptyState icon={<FlaskConical size={28} />} title={t(($) => $.repo.notFound)} />;

  const group = data.groups.find((g) => g.id === repo.groupId);
  const canManage = canManageQaRepo(repo, me);
  const creator = user(repo.createdBy);
  const isWeb = /^https?:\/\//.test(repo.url);

  const remove = async () => {
    if (!confirm(t(($) => $.repo.removeConfirm, { name: repo.name }))) return;
    try {
      await deleteQaRepo(repo.id);
      navigate({ page: 'automatizacion-qa' });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <div className="page">
      <header className="page-header">
        <nav className="breadcrumb" aria-label={t(($) => $.repo.path)}>
          <a href={href({ page: 'automatizacion-qa' })}>
            <FlaskConical size={15} /> {t(($) => $.app.nav.qa)}
          </a>
          <ChevronRight size={14} className="muted" />
          <span aria-current="page">{repo.name}</span>
        </nav>
        <div className="page-actions">
          {canManage && (
            <>
              <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
                <Pencil size={14} /> {t(($) => $.repo.edit)}
              </button>
              <button type="button" className="btn btn-ghost btn-sm btn-danger" onClick={() => void remove()}>
                <Trash2 size={14} /> {t(($) => $.repo.remove)}
              </button>
            </>
          )}
        </div>
      </header>
      <div className="page-body">
        <div className="qa-page">
          <section className="qa-card" aria-label={t(($) => $.repo.details)}>
            <dl className="qa-props">
              <dt>{t(($) => $.repo.framework)}</dt>
              <dd>
                <FrameworkBadge framework={repo.framework} />
              </dd>
              <dt>{t(($) => $.repo.group)}</dt>
              <dd>
                {group && (
                  <>
                    <GroupBadge group={group} size={16} /> {group.name}
                  </>
                )}
              </dd>
              <dt>{t(($) => $.repo.branch)}</dt>
              <dd>
                <GitBranch size={13} className="muted" /> <code>{repo.branch}</code>
              </dd>
              <dt>{t(($) => $.repo.url)}</dt>
              <dd className="qa-url">
                <code>{repo.url}</code>
                {isWeb && (
                  <a className="icon-btn icon-btn-sm" href={repo.url} target="_blank" rel="noopener noreferrer" title={t(($) => $.repo.openUrl)}>
                    <ExternalLink size={14} />
                  </a>
                )}
              </dd>
            </dl>
            {creator && <p className="muted qa-created">{t(($) => $.repo.createdBy, { name: creator.name, date: formatDateTime(repo.createdAt) })}</p>}
          </section>

          <section className="qa-card">
            <h2>{t(($) => $.clone.title)}</h2>
            <CopyCommand command={qaCloneCommand(repo)} />
            <p className="muted">{t(($) => $.clone.hint)}</p>
          </section>

          <section className="qa-card">
            <h2>{t(($) => $.instructions.title)}</h2>
            {repo.instructions ? (
              <Markdown source={repo.instructions} />
            ) : (
              <p className="muted">
                {t(($) => $.instructions.empty)} {canManage && t(($) => $.instructions.emptyCanEdit)}
              </p>
            )}
          </section>

          <LocalCopyPanel repo={repo} />
        </div>
      </div>
      {editing && <QaRepoModal repo={repo} onClose={() => setEditing(false)} />}
    </div>
  );
}
