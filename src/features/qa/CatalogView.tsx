import { Ban, ChevronRight, CircleCheck, Crosshair, FileText, Search, Tag, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { QaCatalog, QaFeature, QaScenario } from '../../../shared/qaAgent';
import { type RunContext, type SkipReason, skipReason, suggestFolderEnvs } from '../../../shared/qaRun';
import { Picker, TriggerText } from '../../components/ui';
import { formatRelative } from '../../lib/format';
import { readPref, writePref } from '../../lib/prefs';
import { buildCatalogTree, type CatalogFolder, catalogTags, filterCatalog } from './catalogTree';
import { CopyCommand } from './CopyCommand';
import { LocalConfigPanel } from './LocalConfigPanel';
import { RunConsole } from './RunConsole';
import { useAgentRun } from './useAgentRun';
import { RunPanel, type RunTarget } from './RunPanel';
import { useSkipText } from './skipText';

const scenarioKey = (f: QaFeature, s: QaScenario) => `${f.path}:${s.line}`;

/** Lo que el árbol necesita para marcar qué corre: el motivo de cada escenario que no corre. */
interface Marks {
  active: boolean;
  reasons: Map<string, SkipReason>;
  target: RunTarget | null;
  onTarget: (target: RunTarget) => void;
}

/**
 * Catálogo de la copia local. A la izquierda: resumen, avisos, búsqueda, tags y árbol (marcando
 * qué corre en el ambiente y runner elegidos). A la derecha: el panel para armar el comando.
 */
export function CatalogView({ catalog, repoId }: { catalog: QaCatalog; repoId: string }) {
  const { t } = useTranslation('qa');
  const envKey = `munay-qa-env-${repoId}`;
  const [query, setQuery] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [env, setEnvState] = useState<string | null>(() => {
    const saved = readPref(envKey, '');
    return catalog.envs.some((e) => e.name === saved) ? saved : null;
  });
  const setEnv = (value: string | null) => {
    setEnvState(value);
    writePref(envKey, value ?? '');
  };
  const [runnerClass, setRunnerClass] = useState<string | null>(null);
  const agent = useAgentRun(repoId);
  const [target, setTarget] = useState<RunTarget | null>(null);
  const [onlyRunnable, setOnlyRunnable] = useState(false);
  const [keepRunnerTags, setKeepRunnerTags] = useState(true);

  const runner = catalog.runners.find((r) => r.className === runnerClass) ?? null;
  // Ambientes por carpeta: lo deducido del archivo de ambientes, y encima lo confirmado en munay-qa.json.
  const suggestion = useMemo(() => suggestFolderEnvs(catalog), [catalog]);
  const scope = useMemo(() => ({ ...suggestion, ...catalog.folderEnvs }), [suggestion, catalog.folderEnvs]);
  const ctx: RunContext = useMemo(
    () => ({ env, runner, tags: tags.length > 0 ? [tags.join(',')] : [], keepRunnerTags, folderEnvs: scope }),
    [env, runner, tags, keepRunnerTags, scope],
  );
  const active = env !== null || runner !== null;
  const reasons = useMemo(() => {
    const out = new Map<string, SkipReason>();
    if (!active) return out;
    for (const f of catalog.features)
      for (const s of f.scenarios) {
        const reason = skipReason(f, s, ctx);
        if (reason) out.set(scenarioKey(f, s), reason);
      }
    return out;
  }, [catalog.features, ctx, active]);

  const allTags = useMemo(() => catalogTags(catalog.features), [catalog]);
  const shown = useMemo(() => {
    const filtered = filterCatalog(catalog.features, query, tags);
    if (!active || !onlyRunnable) return filtered;
    return filtered.flatMap((f) => {
      const scenarios = f.scenarios.filter((s) => !reasons.has(scenarioKey(f, s)));
      return scenarios.length > 0 ? [{ ...f, scenarios }] : [];
    });
  }, [catalog.features, query, tags, active, onlyRunnable, reasons]);
  const tree = useMemo(() => buildCatalogTree(catalog, shown), [catalog, shown]);
  const filtering = query.trim() !== '' || tags.length > 0 || (active && onlyRunnable);
  const scenarios = catalog.features.reduce((n, f) => n + f.scenarios.length, 0);
  const marks: Marks = { active, reasons, target, onTarget: setTarget };
  const envNames = useMemo(() => catalog.envs.map((e) => e.name), [catalog.envs]);

  return (
    <div className="qa-workbench">
      <div className="qa-catalog">
        <div className="qa-summary">
          {catalog.buildTool && <span className="badge">{t(($) => $.catalog[catalog.buildTool === 'maven' ? 'maven' : 'gradle'])}</span>}
          <span>{t(($) => $.catalog.features, { count: catalog.features.length })}</span>
          <span>{t(($) => $.catalog.scenarios, { count: scenarios })}</span>
          <span>{t(($) => $.catalog.runners, { count: catalog.runners.length })}</span>
          <span>{t(($) => $.catalog.envs, { count: catalog.envs.length })}</span>
          <span className="muted qa-summary-when">{t(($) => $.catalog.scannedAt, { when: formatRelative(catalog.scannedAt) })}</span>
        </div>

        {catalog.warnings.length > 0 && (
          <ul className="qa-warnings">
            {catalog.warnings.map((w, i) => (
              <li key={i}>
                <TriangleAlert size={14} /> {t(($) => $.catalog.warning[w.code])} {w.path && <code>{w.path}</code>}
              </li>
            ))}
          </ul>
        )}

        {agent.run?.repoId === repoId && <RunConsole agent={agent} run={agent.run} />}

        <div className="qa-catalog-tools">
          <label className="filter-search">
            <Search size={14} className="muted" />
            <input
              value={query}
              placeholder={t(($) => $.catalog.search)}
              aria-label={t(($) => $.catalog.searchLabel)}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {allTags.length > 0 && (
            <Picker
              label={t(($) => $.catalog.tagsLabel)}
              multiple
              clearable
              value={tags}
              onChange={(v) => setTags(Array.isArray(v) ? v : [v])}
              options={allTags.map(({ tag, count }) => ({ value: tag, label: `${tag} (${count})` }))}
              className={tags.length ? 'qa-tags-on' : ''}
              trigger={
                <TriggerText>
                  <Tag size={14} /> {tags.length === 1 ? tags[0] : t(($) => $.catalog.tags)}
                  {tags.length > 1 && <span className="filter-count">{tags.length}</span>}
                </TriggerText>
              }
            />
          )}
          {active && (
            <label className="qa-check">
              <input type="checkbox" checked={onlyRunnable} onChange={(e) => setOnlyRunnable(e.target.checked)} />
              {t(($) => $.run.onlyRunnable)}
            </label>
          )}
        </div>

        {shown.length === 0 && catalog.features.length > 0 ? (
          <p className="muted">{t(($) => $.catalog.noResults)}</p>
        ) : (
          <FolderNode folder={tree} open={filtering} marks={marks} top />
        )}

        <RunnersSection catalog={catalog} />
        <EnvsSection catalog={catalog} suggestion={suggestion} />
      </div>

      <div className="qa-side">
        <RunPanel
          catalog={catalog}
          env={env}
          onEnv={setEnv}
          runner={runner}
          onRunner={(className) => setRunnerClass(className)}
          target={target}
          onClearTarget={() => setTarget(null)}
          tags={tags}
          keepRunnerTags={keepRunnerTags}
          onKeepRunnerTags={setKeepRunnerTags}
          ctx={ctx}
          suggestion={suggestion}
          agent={agent}
          repoId={repoId}
        />
        <LocalConfigPanel repoId={repoId} envs={envNames} />
      </div>
    </div>
  );
}

/** Escenarios que corren de un total, recorriendo la carpeta entera. */
function folderStats(folder: CatalogFolder, reasons: Map<string, SkipReason>): { total: number; runnable: number } {
  let total = 0;
  let runnable = 0;
  const visit = (f: CatalogFolder) => {
    for (const feature of f.features)
      for (const s of feature.scenarios) {
        total++;
        if (!reasons.has(scenarioKey(feature, s))) runnable++;
      }
    for (const child of f.folders) visit(child);
  };
  visit(folder);
  return { total, runnable };
}

/** Una carpeta del árbol: plegada por defecto (salvo la raíz y mientras se busca). */
function FolderNode({ folder, open, marks, top = false }: { folder: CatalogFolder; open: boolean; marks: Marks; top?: boolean }) {
  const { t } = useTranslation('qa');
  const body = (
    <>
      {folder.folders.map((f) => (
        <FolderNode key={f.path} folder={f} open={open} marks={marks} />
      ))}
      {folder.features.map((f) => (
        <FeatureNode key={f.path} feature={f} open={open} marks={marks} />
      ))}
    </>
  );
  if (top) return <div className="qa-tree">{body}</div>;
  const stats = marks.active ? folderStats(folder, marks.reasons) : null;
  return (
    <details className={`qa-folder-node${stats && stats.runnable === 0 ? ' qa-off' : ''}`} open={open || undefined}>
      <summary>
        <ChevronRight size={14} className="qa-caret" />
        <span className="qa-main">
          <span className="qa-folder-name">{folder.label ?? folder.name}</span>
          {folder.label && <span className="muted qa-folder-path">{folder.name}</span>}
        </span>
        <span className="muted qa-counts">
          {stats ? (
            <span className={stats.runnable > 0 ? 'qa-runnable' : ''}>{t(($) => $.run.runnableOf, { runnable: stats.runnable, total: stats.total })}</span>
          ) : (
            <>
              <span>{t(($) => $.catalog.features, { count: folder.featureCount })}</span>
              <span>{t(($) => $.catalog.scenarios, { count: folder.scenarioCount })}</span>
            </>
          )}
        </span>
      </summary>
      <div className="qa-folder-body">{body}</div>
    </details>
  );
}

function TargetButton({ selected, onClick }: { selected: boolean; onClick: () => void }) {
  const { t } = useTranslation('qa');
  return (
    <button
      type="button"
      className={`btn btn-ghost btn-icon qa-target${selected ? ' qa-target-on' : ''}`}
      title={t(($) => $.run.useTarget)}
      aria-label={t(($) => $.run.useTarget)}
      aria-pressed={selected}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
    >
      <Crosshair size={14} />
    </button>
  );
}

function FeatureNode({ feature, open, marks }: { feature: QaFeature; open: boolean; marks: Marks }) {
  const { t } = useTranslation('qa');
  const skipText = useSkipText();
  const file = feature.path.slice(feature.path.lastIndexOf('/') + 1);
  const runnable = feature.scenarios.filter((s) => !marks.reasons.has(scenarioKey(feature, s))).length;
  const isTarget = (line?: number) => marks.target?.path === feature.path && marks.target.line === line;
  return (
    <details className={`qa-feature${marks.active && runnable === 0 ? ' qa-off' : ''}`} open={open || undefined}>
      <summary>
        <ChevronRight size={14} className="qa-caret" />
        <FileText size={14} className="muted" />
        <span className="qa-main">
          <span className="qa-feature-name">{feature.name || file}</span>
          {feature.name && <span className="muted qa-file">{file}</span>}
          {feature.tags.map((tag) => (
            <span key={tag} className="qa-tag">
              {tag}
            </span>
          ))}
        </span>
        <span className="muted qa-counts">
          {marks.active ? (
            <span className={runnable > 0 ? 'qa-runnable' : ''}>{t(($) => $.run.runnableOf, { runnable, total: feature.scenarios.length })}</span>
          ) : (
            t(($) => $.catalog.scenarios, { count: feature.scenarios.length })
          )}
        </span>
        <TargetButton selected={isTarget(undefined)} onClick={() => marks.onTarget({ path: feature.path, name: feature.name || file })} />
      </summary>
      <ul className="qa-scenarios">
        {feature.scenarios.map((s) => {
          const reason = marks.reasons.get(scenarioKey(feature, s));
          return (
            <li key={s.line} className={reason ? 'qa-off' : ''}>
              <span className="muted qa-line" title={t(($) => $.catalog.line, { line: s.line })}>
                {s.line}
              </span>
              {marks.active &&
                (reason ? (
                  <Ban size={13} className="qa-status qa-status-off" aria-hidden="true" />
                ) : (
                  <CircleCheck size={13} className="qa-status qa-status-on" aria-hidden="true" />
                ))}
              <span className="qa-main">
                <span className="qa-scenario-name">{s.name || t(($) => $.catalog.unnamed)}</span>
                {s.outline && <span className="badge">{t(($) => $.catalog.outline)}</span>}
                {s.tags.map((tag) => (
                  <span key={tag} className="qa-tag">
                    {tag}
                  </span>
                ))}
                {reason && <span className="qa-reason">{skipText(reason)}</span>}
              </span>
              <TargetButton
                selected={isTarget(s.line)}
                onClick={() => marks.onTarget({ path: feature.path, line: s.line, name: s.name || feature.name || file })}
              />
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function RunnersSection({ catalog }: { catalog: QaCatalog }) {
  const { t } = useTranslation('qa');
  return (
    <details className="qa-section">
      <summary>
        {t(($) => $.catalog.runnersTitle)} <span className="count">{catalog.runners.length}</span>
      </summary>
      {catalog.runners.length === 0 ? (
        <p className="muted">{t(($) => $.catalog.noRunners)}</p>
      ) : (
        <ul className="qa-plain-list">
          {catalog.runners.map((r) => (
            <li key={r.path} title={r.path}>
              <code>{r.className}</code>
              {r.defaultEnv && (
                <span className="badge">
                  {r.fixedEnv ? t(($) => $.run.fixedEnv, { env: r.defaultEnv }) : t(($) => $.run.runnerDefault, { env: r.defaultEnv })}
                </span>
              )}
              {r.tags
                .filter((tag) => tag !== '~@ignore')
                .map((tag) => (
                  <span key={tag} className="qa-tag">
                    {tag}
                  </span>
                ))}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

/** Ambientes detectados, lo que contiene cada uno y, si se puede deducir, la propuesta de `envsByFolder`. */
function EnvsSection({ catalog, suggestion }: { catalog: QaCatalog; suggestion: Record<string, string[]> }) {
  const { t } = useTranslation('qa');
  const scoped = Object.entries(catalog.folderEnvs);
  return (
    <details className="qa-section" open={Object.keys(suggestion).length > 0 || undefined}>
      <summary>
        {t(($) => $.catalog.envsTitle)} <span className="count">{catalog.envs.length}</span>
      </summary>
      {catalog.envs.length === 0 ? (
        <p className="muted">{t(($) => $.catalog.noEnvs)}</p>
      ) : (
        <ul className="qa-plain-list">
          {catalog.envs.map((e) => (
            <li key={e.name}>
              <code>{e.name}</code>
              {catalog.defaultEnv === e.name && <span className="badge badge-accent">{t(($) => $.catalog.defaultEnv)}</span>}
              {e.groups.length > 0 && <span>{t(($) => $.run.contains, { groups: e.groups.join(', ') })}</span>}
              <span className="muted">{e.sources.map((s) => t(($) => $.catalog.source[s])).join(' · ')}</span>
            </li>
          ))}
        </ul>
      )}
      {catalog.envFile && <p className="muted">{t(($) => $.run.envFile, { file: catalog.envFile })}</p>}
      {scoped.length > 0 && (
        <>
          <h4 className="qa-subtitle">{t(($) => $.run.byFolder)}</h4>
          <ul className="qa-plain-list">
            {scoped.map(([folder, envs]) => (
              <li key={folder}>
                <code>{folder}</code> <span>{envs.join(', ')}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {Object.keys(suggestion).length > 0 && (
        <div className="qa-suggestion">
          <p>{t(($) => $.run.suggestion)}</p>
          <CopyCommand block command={JSON.stringify({ envsByFolder: suggestion }, null, 2)} />
          <p className="muted">{t(($) => $.run.suggestionHint)}</p>
        </div>
      )}
    </details>
  );
}
