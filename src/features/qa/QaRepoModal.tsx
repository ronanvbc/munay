import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  checkQaRepoInput,
  isQaFrameworkReady,
  QA_DEFAULT_BRANCH,
  QA_FRAMEWORKS,
  QA_LIMITS,
  QA_PROBLEM_CODE,
  type QaFramework,
  type QaRepo,
} from '../../../shared/qa';
import type { Id } from '../../../shared/types';
import { Modal } from '../../components/Modal';
import { errorMessage } from '../../lib/api';
import { errorText } from '../../lib/i18n';
import { navigate } from '../../lib/router';
import { useStore } from '../../lib/store';
import { FrameworkBadge } from './FrameworkBadge';

/** Añadir (sin `repo`) o editar un repositorio. Se comprueba con la misma regla que el servidor. */
export function QaRepoModal({ repo, onClose }: { repo?: QaRepo; onClose: () => void }) {
  const { t } = useTranslation('qa');
  const { data, saveQaRepo } = useStore();
  const [groupId, setGroupId] = useState<Id>(repo?.groupId ?? data.groups[0]?.id ?? '');
  const [name, setName] = useState(repo?.name ?? '');
  const [url, setUrl] = useState(repo?.url ?? '');
  const [branch, setBranch] = useState(repo?.branch ?? QA_DEFAULT_BRANCH);
  const [framework, setFramework] = useState<QaFramework>(repo?.framework ?? 'karate');
  const [instructions, setInstructions] = useState(repo?.instructions ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const checked = checkQaRepoInput({ name, url, branch, framework, instructions });
    if (!checked.ok) {
      setError(errorText(QA_PROBLEM_CODE[checked.problem]));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await saveQaRepo({ ...checked.value, groupId }, repo?.id);
      onClose();
      if (!repo) navigate({ page: 'qa-repo', repoId: saved.id });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={repo ? t(($) => $.form.titleEdit) : t(($) => $.form.titleNew)} onClose={onClose} size="wide">
      <form className="form" onSubmit={submit}>
        <div className="field-row">
          <label className="field">
            <span>{t(($) => $.form.name)}</span>
            <input
              data-autofocus
              value={name}
              maxLength={QA_LIMITS.name}
              placeholder={t(($) => $.form.namePlaceholder)}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span>{t(($) => $.form.group)}</span>
            {/* El grupo no cambia después: el repositorio pertenece a él (y a sus permisos). */}
            <select value={groupId} onChange={(e) => setGroupId(e.target.value)} disabled={Boolean(repo)} required>
              {data.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>{t(($) => $.form.url)}</span>
          <input
            value={url}
            maxLength={QA_LIMITS.url}
            placeholder={t(($) => $.form.urlPlaceholder)}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => setUrl(e.target.value)}
            required
          />
          <small className="muted">{t(($) => $.form.urlHint)}</small>
        </label>
        <div className="field-row">
          <label className="field">
            <span>{t(($) => $.form.branch)}</span>
            <input value={branch} maxLength={QA_LIMITS.branch} spellCheck={false} onChange={(e) => setBranch(e.target.value)} required />
          </label>
          <fieldset className="field">
            <legend>{t(($) => $.framework.label)}</legend>
            <div className="qa-frameworks" role="radiogroup" aria-label={t(($) => $.framework.label)}>
              {QA_FRAMEWORKS.map((f) => {
                const ready = isQaFrameworkReady(f);
                return (
                  <label key={f} className={`qa-framework${framework === f ? ' qa-framework-on' : ''}${ready ? '' : ' qa-framework-soon'}`}>
                    <input type="radio" name="framework" value={f} checked={framework === f} disabled={!ready} onChange={() => setFramework(f)} />
                    <FrameworkBadge framework={f} />
                    {!ready && <span className="badge">{t(($) => $.framework.soon)}</span>}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>
        <label className="field">
          <span>{t(($) => $.form.instructions)}</span>
          <textarea
            rows={7}
            value={instructions}
            maxLength={QA_LIMITS.instructions}
            placeholder={t(($) => $.form.instructionsPlaceholder)}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            {t(($) => $.form.cancel)}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !groupId}>
            {repo ? t(($) => $.form.save) : t(($) => $.form.create)}
          </button>
        </div>
      </form>
    </Modal>
  );
}
