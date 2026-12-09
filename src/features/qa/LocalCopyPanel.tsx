import { Download, FolderOpen, Laptop, Link2, RefreshCw, Unlink } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { isQaFrameworkReady, type QaRepo } from '../../../shared/qa';
import { QA_AGENT_PROTOCOL, type QaAgentDownloadInfo, type QaAgentStatus, type QaCatalog } from '../../../shared/qaAgent';
import { Modal } from '../../components/Modal';
import { api } from '../../lib/api';
import { readPref, writePref } from '../../lib/prefs';
import {
  AgentError,
  agentCatalog,
  agentCommand,
  agentPort,
  agentStatus,
  linkedFolder,
  linkFolder,
  pairAgent,
  setAgentPort,
  unlinkFolder,
} from '../../lib/qaAgent';
import { CatalogView } from './CatalogView';
import { CopyCommand } from './CopyCommand';

const DOWNLOAD = '/api/qa/agent/download';
type AgentErrorCode = AgentError['code'];
const agentErrorCode = (e: unknown): AgentErrorCode => (e instanceof AgentError ? e.code : 'invalidResponse');
const DISMISSED_KEY = 'munay-qa-agent-update-dismissed';

type Phase =
  | { kind: 'checking' }
  | { kind: 'offline' }
  | { kind: 'incompatible' }
  | { kind: 'unpaired' }
  | { kind: 'unlinked' }
  | { kind: 'linked'; folder: string };

/**
 * «Tu copia local»: guía para abrir el agente, enlazar este navegador, vincular la carpeta y ver el
 * catálogo. Todo va del navegador al agente de tu equipo; nada de esto pasa por el servidor.
 */
export function LocalCopyPanel({ repo }: { repo: QaRepo }) {
  const { t } = useTranslation('qa');
  const [phase, setPhase] = useState<Phase>({ kind: 'checking' });
  const [status, setStatus] = useState<QaAgentStatus | null>(null);
  const [info, setInfo] = useState<QaAgentDownloadInfo | null>(null);
  const [error, setError] = useState<AgentErrorCode | null>(null);
  const [busy, setBusy] = useState(false);
  const check = useCallback(async () => {
    setPhase({ kind: 'checking' });
    setError(null);
    try {
      const s = await agentStatus();
      setStatus(s);
      if (s.protocol !== QA_AGENT_PROTOCOL) return setPhase({ kind: 'incompatible' });
      if (!s.paired) return setPhase({ kind: 'unpaired' });
      const linked = await linkedFolder(repo.id);
      setPhase(linked.folder ? { kind: 'linked', folder: linked.folder } : { kind: 'unlinked' });
    } catch (e) {
      if (e instanceof AgentError && e.code === 'unauthorized') return setPhase({ kind: 'unpaired' });
      setStatus(null);
      setPhase({ kind: 'offline' });
      if (e instanceof AgentError && e.code !== 'unreachable') setError(e.code);
    }
  }, [repo.id]);

  useEffect(() => {
    void check();
    void api
      .get<QaAgentDownloadInfo>('/api/qa/agent/info')
      .then(setInfo)
      .catch(() => setInfo(null));
  }, [check]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await check();
    } catch (e) {
      setError(agentErrorCode(e));
    } finally {
      setBusy(false);
    }
  };

  const outdated = Boolean(status && info?.sha256 && status.sha256 !== info.sha256);
  const [dismissed, setDismissed] = useState(() => readPref(DISMISSED_KEY, ''));
  const showUpdate = outdated && phase.kind !== 'incompatible' && info?.sha256 !== dismissed;

  if (!isQaFrameworkReady(repo.framework))
    return (
      <section className="qa-card">
        <h2>
          <Laptop size={16} /> {t(($) => $.local.title)}
        </h2>
        <p className="muted">{t(($) => $.local.playwrightSoon)}</p>
      </section>
    );

  return (
    <section className="qa-card qa-local" aria-busy={busy || phase.kind === 'checking'}>
      <h2>
        <Laptop size={16} /> {t(($) => $.local.title)}
        {outdated && (
          <a className="badge badge-accent" href={DOWNLOAD} download>
            {t(($) => $.local.updateBadge)}
          </a>
        )}
      </h2>
      <p className="muted">{t(($) => $.local.privacy)}</p>

      {phase.kind === 'checking' && <p className="muted">{t(($) => $.local.checking)}</p>}

      {phase.kind === 'offline' && <OfflineSteps available={info?.available !== false} onRetry={() => void check()} />}

      {phase.kind === 'incompatible' && (
        <div className="notice">
          <p>{t(($) => $.local.incompatible)}</p>
          <a className="btn btn-sm" href={DOWNLOAD} download>
            <Download size={14} /> {t(($) => $.local.download)}
          </a>
        </div>
      )}

      {phase.kind === 'unpaired' && <PairForm busy={busy} onPair={(code) => run(() => pairAgent(code))} />}

      {phase.kind === 'unlinked' && <FolderForm busy={busy} onLink={(folder) => run(() => linkFolder(repo.id, folder, repo.framework))} />}

      {phase.kind === 'linked' && (
        <Linked
          repo={repo}
          folder={phase.folder}
          onUnlink={() => {
            if (confirm(t(($) => $.local.unlinkConfirm))) void run(() => unlinkFolder(repo.id));
          }}
          onChange={(folder) => run(() => linkFolder(repo.id, folder, repo.framework))}
          busy={busy}
        />
      )}

      {error && (
        <p className="error" role="alert">
          {t(($) => $.agentError[error])}
        </p>
      )}

      {showUpdate && (
        <Modal title={t(($) => $.update.title)} onClose={() => setDismissed(info?.sha256 ?? '')}>
          <div className="form">
            <p>{t(($) => $.update.text)}</p>
            <div className="form-actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  writePref(DISMISSED_KEY, info?.sha256 ?? '');
                  setDismissed(info?.sha256 ?? '');
                }}
              >
                {t(($) => $.update.later)}
              </button>
              <a className="btn btn-primary" href={DOWNLOAD} download onClick={() => setDismissed(info?.sha256 ?? '')}>
                <Download size={14} /> {t(($) => $.local.download)}
              </a>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

/** El agente no responde: cómo descargarlo y abrirlo (el comando lleva la dirección de esta Munay). */
function OfflineSteps({ available, onRetry }: { available: boolean; onRetry: () => void }) {
  const { t } = useTranslation(['qa', 'errors']);
  const [port, setPort] = useState(String(agentPort()));
  const portChanged = Number(port) !== agentPort();
  const windows = navigator.userAgent.includes('Windows');
  return (
    <div className="qa-steps">
      <h3>{t(($) => $.local.offlineTitle)}</h3>
      <ol>
        <li>
          <span>{t(($) => $.local.step1)}</span>
          {available ? (
            <a className="btn btn-sm" href={DOWNLOAD} download>
              <Download size={14} /> {t(($) => $.local.download)}
            </a>
          ) : (
            <span className="error">{t(($) => $.errors.qa.agentMissing)}</span>
          )}
        </li>
        <li>
          <span>{t(($) => (windows ? $.local.step2Windows : $.local.step2))}</span>
          <CopyCommand command={agentCommand(windows, window.location.origin, agentPort())} />
          <small className="muted">{t(($) => $.local.step2Hint)}</small>
        </li>
        <li>
          <span>{t(($) => $.local.step3)}</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={onRetry}>
            <RefreshCw size={14} /> {t(($) => $.local.retry)}
          </button>
        </li>
        <li className="muted">{t(($) => $.local.step4)}</li>
        <li className="muted">{t(($) => $.local.step5)}</li>
      </ol>
      {!window.isSecureContext && <p className="error">{t(($) => $.local.insecure)}</p>}
      <form
        className="qa-port"
        onSubmit={(e) => {
          e.preventDefault();
          const n = Number(port);
          if (Number.isInteger(n) && n >= 1024 && n <= 65535) {
            setAgentPort(n);
            onRetry();
          }
        }}
      >
        <label>
          <span className="muted">{t(($) => $.local.port)}</span>
          <input value={port} inputMode="numeric" size={6} onChange={(e) => setPort(e.target.value.replace(/\D/g, '').slice(0, 5))} />
        </label>
        {portChanged && (
          <button type="submit" className="btn btn-sm">
            {t(($) => $.local.portSave)}
          </button>
        )}
      </form>
    </div>
  );
}

function PairForm({ busy, onPair }: { busy: boolean; onPair: (code: string) => void }) {
  const { t } = useTranslation('qa');
  const [code, setCode] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (code.trim()) onPair(code);
  };
  return (
    <form className="qa-inline-form" onSubmit={submit}>
      <label className="field">
        <span>{t(($) => $.local.pairTitle)}</span>
        <input
          className="qa-code"
          value={code}
          placeholder={t(($) => $.local.codePlaceholder)}
          aria-label={t(($) => $.local.pairCode)}
          autoComplete="one-time-code"
          spellCheck={false}
          maxLength={8}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
      </label>
      <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !code.trim()}>
        <Link2 size={14} /> {t(($) => $.local.pair)}
      </button>
    </form>
  );
}

function FolderForm({ busy, onLink, initial = '', onCancel }: { busy: boolean; onLink: (folder: string) => void; initial?: string; onCancel?: () => void }) {
  const { t } = useTranslation('qa');
  const [folder, setFolder] = useState(initial);
  return (
    <form
      className="qa-inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (folder.trim()) onLink(folder.trim());
      }}
    >
      <label className="field">
        <span>{t(($) => $.local.linkTitle)}</span>
        <input value={folder} placeholder={t(($) => $.local.folderPlaceholder)} spellCheck={false} onChange={(e) => setFolder(e.target.value)} />
        <small className="muted">{t(($) => $.local.linkHint)}</small>
      </label>
      <div className="qa-inline-actions">
        {onCancel && (
          <button type="button" className="btn btn-sm" onClick={onCancel}>
            {t(($) => $.local.cancel)}
          </button>
        )}
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !folder.trim()}>
          <FolderOpen size={14} /> {t(($) => $.local.link)}
        </button>
      </div>
    </form>
  );
}

/** Carpeta vinculada: su ruta, acciones y el catálogo (se lee al abrir y con «Actualizar»). */
function Linked({
  repo,
  folder,
  busy,
  onUnlink,
  onChange,
}: {
  repo: QaRepo;
  folder: string;
  busy: boolean;
  onUnlink: () => void;
  onChange: (folder: string) => void;
}) {
  const { t } = useTranslation('qa');
  const [catalog, setCatalog] = useState<QaCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AgentErrorCode | null>(null);
  const [changing, setChanging] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `folder` cambia cuando se vincula otra carpeta y hay que leerla de nuevo.
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCatalog(await agentCatalog(repo.id));
    } catch (e) {
      setError(agentErrorCode(e));
    } finally {
      setLoading(false);
    }
  }, [repo.id, folder]);

  useEffect(() => {
    void load();
  }, [load]);

  if (changing) return <FolderForm busy={busy} initial={folder} onCancel={() => setChanging(false)} onLink={(f) => onChange(f)} />;

  return (
    <div className="qa-linked">
      <div className="qa-folder">
        <span className="muted">{t(($) => $.local.folder)}</span>
        <code>{folder}</code>
        <span className="qa-folder-actions">
          <button type="button" className="btn btn-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} /> {t(($) => $.local.refresh)}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChanging(true)}>
            <FolderOpen size={14} /> {t(($) => $.local.change)}
          </button>
          <button type="button" className="btn btn-ghost btn-sm btn-danger" onClick={onUnlink} disabled={busy}>
            <Unlink size={14} /> {t(($) => $.local.unlink)}
          </button>
        </span>
      </div>
      {loading && !catalog && <p className="muted">{t(($) => $.local.loading)}</p>}
      {error && (
        <p className="error" role="alert">
          {t(($) => $.agentError[error])}
        </p>
      )}
      {catalog && <CatalogView catalog={catalog} repoId={repo.id} />}
    </div>
  );
}
