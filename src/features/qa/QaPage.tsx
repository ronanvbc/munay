import { FlaskConical, GitBranch, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { GroupBadge } from '../../components/GroupBadge';
import { PageHeader } from '../../components/PageHeader';
import { EmptyState } from '../../components/ui';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { FrameworkBadge } from './FrameworkBadge';
import { QaRepoModal } from './QaRepoModal';

/** Automatización QA: los repositorios de pruebas de los grupos que ves. */
export function QaPage() {
  const { t } = useTranslation(['qa', 'app']);
  const { data } = useStore();
  const [adding, setAdding] = useState(false);
  const canAdd = data.groups.length > 0;

  return (
    <div className="page">
      <PageHeader title={t(($) => $.app.nav.qa)} icon={<FlaskConical size={18} className="muted" />}>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!canAdd}
          title={canAdd ? undefined : t(($) => $.page.noGroups)}
          onClick={() => setAdding(true)}
        >
          <Plus size={14} /> {t(($) => $.page.add)}
        </button>
      </PageHeader>
      <div className="page-body">
        <div className="qa-page">
          <p className="notice">{t(($) => $.page.intro)}</p>
          {data.qaRepos.length === 0 ? (
            <EmptyState icon={<FlaskConical size={26} />} title={t(($) => $.page.emptyTitle)}>
              {canAdd ? t(($) => $.page.emptyText) : t(($) => $.page.noGroups)}
            </EmptyState>
          ) : (
            <ul className="qa-list" aria-label={t(($) => $.page.listLabel)}>
              {data.qaRepos.map((r) => {
                const group = data.groups.find((g) => g.id === r.groupId);
                return (
                  <li key={r.id}>
                    <a className="qa-row" href={href({ page: 'qa-repo', repoId: r.id })}>
                      <FrameworkBadge framework={r.framework} />
                      <span className="qa-row-main">
                        <strong>{r.name}</strong>
                        <span className="qa-row-url">{r.url}</span>
                      </span>
                      <span className="qa-row-meta">
                        <GitBranch size={13} /> {r.branch}
                      </span>
                      {group && (
                        <span className="qa-row-meta">
                          <GroupBadge group={group} size={16} /> {group.name}
                        </span>
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      {adding && <QaRepoModal onClose={() => setAdding(false)} />}
    </div>
  );
}
