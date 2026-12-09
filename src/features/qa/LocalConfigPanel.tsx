import { CircleAlert, CircleCheck, Copy, Lock, Plus, Search, Settings, Trash2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { QaConfigFile, QaConfigKey, QaLocalConfig } from '../../../shared/qaAgent';
import { Picker, TriggerText } from '../../components/ui';
import { AgentError, agentConfig, copyAgentConfig, saveAgentConfig } from '../../lib/qaAgent';
import { type ConfigRow, groupConfig } from './configGroups';

type ErrorCode = AgentError['code'];
const errorCode = (e: unknown): ErrorCode => (e instanceof AgentError ? e.code : 'invalidResponse');
const writable = (f: QaConfigFile) => f.git === 'ignored' || f.git === 'noGit';

/** Cambios sin guardar: clave → nuevo valor, o null para quitarla. */
type Drafts = Map<string, string | null>;

/**
 * «Configuración local»: el `local.properties` (o `.env`) de tu copia, con las claves de su
 * plantilla. Los valores van del navegador a tu equipo; las contraseñas no se vuelven a mostrar.
 */
export function LocalConfigPanel({ repoId, envs }: { repoId: string; envs: string[] }) {
  const { t } = useTranslation('qa');
  const [config, setConfig] = useState<QaLocalConfig | null>(null);
  const [fileIndex, setFileIndex] = useState(0);
  const [drafts, setDrafts] = useState<Drafts>(new Map());
  const [error, setError] = useState<ErrorCode | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [query, setQuery] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setConfig(await agentConfig(repoId));
    } catch (e) {
      setError(errorCode(e));
    }
  }, [repoId]);
  useEffect(() => {
    void load();
  }, [load]);

  const file = config?.files[fileIndex] ?? null;
  const sections = useMemo(() => (file ? groupConfig(file.keys, envs) : []), [file, envs]);

  const run = async (fn: () => Promise<QaLocalConfig>) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      setConfig(await fn());
      setDrafts(new Map());
      setSaved(true);
    } catch (e) {
      setError(errorCode(e));
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    if (!file) return;
    const set: Record<string, string> = {};
    const remove: string[] = [];
    for (const [k, v] of drafts)
      if (v === null) remove.push(k);
      else set[k] = v;
    void run(() => saveAgentConfig(repoId, file.path, set, remove));
  };

  const setDraft = (key: string, value: string | null) => {
    setSaved(false);
    setDrafts((prev) => new Map(prev).set(key, value));
  };
  const undoDraft = (key: string) =>
    setDrafts((prev) => {
      const next = new Map(prev);
      next.delete(key);
      return next;
    });

  if (!config)
    return (
      <section className="qa-config">
        <Title />
        {error ? (
          <p className="error" role="alert">
            {t(($) => $.agentError[error])}
          </p>
        ) : (
          <p className="muted">{t(($) => $.local.loading)}</p>
        )}
      </section>
    );

  if (!file)
    return (
      <section className="qa-config">
        <Title />
        <p className="muted">{t(($) => $.config.noTemplate)}</p>
      </section>
    );

  const canWrite = writable(file);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rowVisible = (row: ConfigRow) =>
    (!onlyPending || row.status === 'missing' || row.status === 'placeholder') &&
    words.every((w) => `${row.base} ${row.key?.description ?? ''} ${row.overrides.map((o) => o.key.key).join(' ')}`.toLowerCase().includes(w));
  const pending = sections.reduce((n, s) => n + s.rows.filter((r) => r.status === 'missing' || r.status === 'placeholder').length, 0);

  return (
    <section className="qa-config" aria-busy={busy}>
      <Title />
      {config.files.length > 1 && (
        <Picker
          label={t(($) => $.config.file)}
          value={String(fileIndex)}
          onChange={(v) => {
            setFileIndex(Number(v));
            setDrafts(new Map());
          }}
          options={config.files.map((f, i) => ({ value: String(i), label: f.path }))}
          trigger={<TriggerText>{file.path}</TriggerText>}
        />
      )}
      <p className="qa-config-file">
        <code>{file.path}</code>
        <GitBadge file={file} />
      </p>
      {!file.exists && (
        <div className="qa-config-note">
          <p>{t(($) => $.config.missingFile, { template: file.template })}</p>
          {file.copyFrom && canWrite && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run(() => copyAgentConfig(repoId, file.path))}>
              <Copy size={14} /> {t(($) => $.config.copyFrom, { folder: file.copyFrom })}
            </button>
          )}
        </div>
      )}
      {!canWrite && <p className="error">{t(($) => (file.git === 'notIgnored' ? $.agentError.configNotIgnored : $.config.gitUnknown))}</p>}

      <div className="qa-config-tools">
        <label className="filter-search">
          <Search size={14} className="muted" />
          <input value={query} placeholder={t(($) => $.config.search)} aria-label={t(($) => $.config.search)} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="qa-check">
          <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} />
          {t(($) => $.config.onlyPending, { pending })}
        </label>
      </div>

      {sections.map((section) => {
        const rows = section.rows.filter(rowVisible);
        if (rows.length === 0) return null;
        const incomplete = section.done < section.required;
        return (
          <details key={section.name} className="qa-config-section" open={incomplete || words.length > 0 || onlyPending || undefined}>
            <summary>
              <span className="qa-folder-name">{section.name}</span>
              {section.required > 0 && (
                <span className={`qa-counts ${incomplete ? 'qa-run-warn' : 'qa-runnable'}`}>
                  {t(($) => $.config.progress, { done: section.done, total: section.required })}
                </span>
              )}
            </summary>
            <ul>
              {rows.map((row) => (
                <ConfigRowView key={row.base} row={row} envs={envs} drafts={drafts} disabled={!canWrite || busy} onDraft={setDraft} onUndo={undoDraft} />
              ))}
            </ul>
          </details>
        );
      })}

      {error && (
        <p className="error" role="alert">
          {t(($) => $.agentError[error])}
        </p>
      )}
      {canWrite && (drafts.size > 0 || saved) && (
        <div className="qa-config-actions">
          {saved && drafts.size === 0 && (
            <span className="qa-runnable">
              <CircleCheck size={13} /> {t(($) => $.config.saved)}
            </span>
          )}
          {drafts.size > 0 && (
            <>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setDrafts(new Map())}>
                {t(($) => $.config.discard)}
              </button>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={save}>
                {t(($) => $.config.save, { count: drafts.size })}
              </button>
            </>
          )}
        </div>
      )}
      <p className="muted qa-config-privacy">
        <Lock size={12} /> {t(($) => $.config.privacy)}
      </p>
    </section>
  );
}

function Title() {
  const { t } = useTranslation('qa');
  return (
    <h3>
      <Settings size={14} /> {t(($) => $.config.title)}
    </h3>
  );
}

function GitBadge({ file }: { file: QaConfigFile }) {
  const { t } = useTranslation('qa');
  if (file.git === 'ignored') return <span className="badge qa-badge-ok">{t(($) => $.config.git.ignored)}</span>;
  if (file.git === 'noGit') return <span className="badge">{t(($) => $.config.git.noGit)}</span>;
  return <span className="badge qa-badge-error">{t(($) => $.config.git[file.git === 'notIgnored' ? 'notIgnored' : 'unknown'])}</span>;
}

interface RowProps {
  row: ConfigRow;
  envs: string[];
  drafts: Drafts;
  disabled: boolean;
  onDraft: (key: string, value: string | null) => void;
  onUndo: (key: string) => void;
}

/** Una clave con su campo, su estado y sus variantes por ambiente (añadir una nueva incluido). */
function ConfigRowView({ row, envs, drafts, disabled, onDraft, onUndo }: RowProps) {
  const { t } = useTranslation('qa');
  const secret = row.key?.secret ?? row.overrides[0]?.key.secret ?? false;
  // Variantes nuevas (aún sin guardar) para ambientes que no tenían.
  const newOverrides = [...drafts.keys()].filter((k) => envs.some((e) => k === `${e}.${row.base}`) && !row.overrides.some((o) => o.key.key === k));
  const usedEnvs = new Set([...row.overrides.map((o) => o.env), ...newOverrides.map((k) => k.slice(0, k.indexOf('.')))]);
  const freeEnvs = envs.filter((e) => !usedEnvs.has(e));
  return (
    <li className={`qa-config-row qa-config-${row.status}`}>
      <div className="qa-config-head">
        <code className="qa-config-key">{row.base}</code>
        {secret && <Lock size={12} className="muted" aria-label={t(($) => $.config.secret)} />}
        {row.status === 'missing' && (
          <span className="qa-run-warn">
            <CircleAlert size={12} /> {t(($) => $.config.status.missing)}
          </span>
        )}
        {row.status === 'placeholder' && <span className="qa-run-warn">{t(($) => $.config.status.placeholder)}</span>}
        {row.key?.optional && row.status === 'optional' && <span className="muted">{t(($) => $.config.status.optional)}</span>}
      </div>
      {row.key?.description && <p className="qa-config-desc">{row.key.description}</p>}
      <Field configKey={row.key ?? { key: row.base, secret }} label={row.base} drafts={drafts} disabled={disabled} onDraft={onDraft} onUndo={onUndo} />
      {row.overrides.map((o) => (
        <div key={o.key.key} className="qa-config-override">
          <span className="badge">{o.env}</span>
          <Field configKey={o.key} label={o.key.key} drafts={drafts} disabled={disabled} onDraft={onDraft} onUndo={onUndo} />
        </div>
      ))}
      {newOverrides.map((k) => (
        <div key={k} className="qa-config-override">
          <span className="badge badge-accent">{k.slice(0, k.indexOf('.'))}</span>
          <Field configKey={{ key: k, secret }} label={k} drafts={drafts} disabled={disabled} onDraft={onDraft} onUndo={onUndo} />
        </div>
      ))}
      {!disabled && freeEnvs.length > 0 && (
        <Picker
          label={t(($) => $.config.addEnv)}
          value=""
          onChange={(env) => onDraft(`${env as string}.${row.base}`, '')}
          options={freeEnvs.map((e) => ({ value: e, label: e }))}
          className="qa-config-add"
          trigger={
            <span className="qa-config-add-text">
              <Plus size={12} /> {t(($) => $.config.addEnv)}
            </span>
          }
        />
      )}
    </li>
  );
}

function Field({
  configKey,
  label,
  drafts,
  disabled,
  onDraft,
  onUndo,
}: {
  configKey: Pick<QaConfigKey, 'key' | 'secret'> & Partial<QaConfigKey>;
  label: string;
  drafts: Drafts;
  disabled: boolean;
  onDraft: (key: string, value: string | null) => void;
  onUndo: (key: string) => void;
}) {
  const { t } = useTranslation('qa');
  const k = configKey.key;
  const draft = drafts.get(k);
  const removing = draft === null;
  const value = draft ?? (configKey.secret ? '' : (configKey.value ?? ''));
  return (
    <div className="qa-config-field">
      <input
        type={configKey.secret ? 'password' : 'text'}
        value={removing ? '' : value}
        aria-label={label}
        disabled={disabled || removing}
        autoComplete={configKey.secret ? 'new-password' : 'off'}
        spellCheck={false}
        placeholder={removing ? t(($) => $.config.willRemove) : configKey.secret && configKey.set ? t(($) => $.config.savedSecret) : ''}
        onChange={(e) => onDraft(k, e.target.value)}
      />
      {draft !== undefined ? (
        <button type="button" className="btn btn-ghost btn-icon" title={t(($) => $.config.undo)} aria-label={t(($) => $.config.undo)} onClick={() => onUndo(k)}>
          <Undo2 size={13} />
        </button>
      ) : (
        configKey.set &&
        !disabled && (
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            title={t(($) => $.config.remove)}
            aria-label={t(($) => $.config.remove)}
            onClick={() => onDraft(k, null)}
          >
            <Trash2 size={13} />
          </button>
        )
      )}
    </div>
  );
}
