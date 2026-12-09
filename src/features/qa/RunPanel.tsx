import { LoaderCircle, Play, TriangleAlert, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { QaCatalog, QaRunner } from '../../../shared/qaAgent';
import { countRunnable, karateCommand, type RunContext, runnerCovers, runnersFor, skipReason } from '../../../shared/qaRun';
import { Picker, TriggerText } from '../../components/ui';
import { CopyCommand } from './CopyCommand';
import { useSkipText } from './skipText';
import type { AgentRun } from './useAgentRun';

/** Lo que se eligió en el árbol para lanzar: una feature entera o un escenario (su línea). */
export interface RunTarget {
  path: string;
  line?: number;
  name: string;
}

interface Props {
  catalog: QaCatalog;
  env: string | null;
  onEnv: (env: string | null) => void;
  runner: QaRunner | null;
  onRunner: (className: string | null) => void;
  target: RunTarget | null;
  onClearTarget: () => void;
  tags: string[];
  keepRunnerTags: boolean;
  onKeepRunnerTags: (keep: boolean) => void;
  ctx: RunContext;
  /** Propuesta de `envsByFolder` sin confirmar: no descarta nada, solo avisa. */
  suggestion: Record<string, string[]>;
  agent: AgentRun;
  repoId: string;
}

const NONE = '';
const short = (className: string) => className.slice(className.lastIndexOf('.') + 1);

/**
 * Panel «Ejecutar»: ambiente, runner y objetivo → cuántos escenarios correrían y el comando para
 * la terminal. En la Fase 3 el mismo comando lo lanzará el agente.
 */
export function RunPanel({
  catalog,
  env,
  onEnv,
  runner,
  onRunner,
  target,
  onClearTarget,
  tags,
  keepRunnerTags,
  onKeepRunnerTags,
  ctx,
  suggestion,
  agent,
  repoId,
}: Props) {
  const { t } = useTranslation('qa');
  const skipText = useSkipText();

  // Runner del comando: el elegido o, si hay objetivo, el más específico que lo lanza.
  const covering = target ? runnersFor(catalog.runners, target.path) : [];
  const chosen = runner ?? covering[0] ?? null;
  const outside = runner !== null && target !== null && !runnerCovers(runner, target.path);
  const runCtx: RunContext = useMemo(() => ({ ...ctx, runner: chosen }), [ctx, chosen]);

  const count = useMemo(() => {
    if (!chosen) return 0;
    let n = 0;
    for (const f of catalog.features) {
      if (target && f.path !== target.path) continue;
      for (const s of f.scenarios) if ((!target?.line || s.line === target.line) && !skipReason(f, s, runCtx)) n++;
    }
    return n;
  }, [catalog.features, chosen, target, runCtx]);

  const targetReason = useMemo(() => {
    if (!target?.line || !chosen) return null;
    const f = catalog.features.find((x) => x.path === target.path);
    const s = f?.scenarios.find((x) => x.line === target.line);
    return f && s ? skipReason(f, s, runCtx) : null;
  }, [catalog.features, target, chosen, runCtx]);

  // Runners del ambiente: los que tienen al menos un escenario que corre en él.
  const [showAll, setShowAll] = useState(false);
  const counts = useMemo(
    () => new Map(catalog.runners.map((r) => [r.className, countRunnable(catalog.features, { ...ctx, runner: r })])),
    [catalog.runners, catalog.features, ctx],
  );
  const related = env ? catalog.runners.filter((r) => (counts.get(r.className) ?? 0) > 0) : catalog.runners;
  const listed = showAll || !env ? catalog.runners : related;
  // Al cambiar a un ambiente donde el runner elegido no corre nada, se vuelve a «Automático».
  useEffect(() => {
    if (env && runner && (counts.get(runner.className) ?? 0) === 0 && !showAll) onRunner(null);
  }, [env, runner, counts, showAll, onRunner]);
  const deduced = env !== null && Object.keys(suggestion).length > 0;

  // Ejecutar: una a la vez por agente. Si se quitan las exclusiones del runner (p. ej. ~@escritura), se pide confirmación.
  const runningHere = agent.run?.status === 'running' && agent.run.repoId === repoId;
  const runningElsewhere = agent.run?.status === 'running' && agent.run.repoId !== repoId;
  const busy = agent.run?.status === 'running';
  const dropsExclusions = ctx.tags.length > 0 && !keepRunnerTags && (chosen?.tags.some((tag) => tag.startsWith('~') && tag !== '~@ignore') ?? false);
  const run = () => {
    if (!chosen) return;
    if (dropsExclusions && !window.confirm(t(($) => $.exec.confirmExclusions, { tags: chosen.tags.filter((tag) => tag !== '~@ignore').join(' ') }))) return;
    void agent.start({
      runner: chosen.className,
      env,
      target: target ? { path: target.path, ...(target.line ? { line: target.line } : {}) } : null,
      tags: ctx.tags,
      keepRunnerTags,
    });
  };

  const command =
    chosen && !outside
      ? karateCommand({
          buildTool: catalog.buildTool,
          runner: chosen,
          env,
          target: target ?? undefined,
          tags: ctx.tags,
          keepRunnerTags,
          classpathRoots: catalog.classpathRoots,
        })
      : null;

  return (
    <aside className="qa-run" aria-label={t(($) => $.run.title)}>
      <h3>
        <Play size={14} /> {t(($) => $.run.title)}
      </h3>

      <div className="qa-run-field">
        <span className="muted">{t(($) => $.run.env)}</span>
        <Picker
          label={t(($) => $.run.env)}
          value={env ?? NONE}
          onChange={(v) => onEnv(v === NONE ? null : (v as string))}
          options={[
            { value: NONE, label: t(($) => $.run.anyEnv) },
            ...catalog.envs.map((e) => ({ value: e.name, label: e.groups.length ? `${e.name} · ${e.groups.join(', ')}` : e.name })),
          ]}
          trigger={<TriggerText>{env ?? t(($) => $.run.anyEnv)}</TriggerText>}
        />
      </div>

      <div className="qa-run-field">
        <span className="muted">{t(($) => $.run.runner)}</span>
        <Picker
          label={t(($) => $.run.runner)}
          value={runner?.className ?? NONE}
          onChange={(v) => onRunner(v === NONE ? null : (v as string))}
          options={[
            { value: NONE, label: t(($) => $.run.anyRunner) },
            ...listed.map((r) => ({
              value: r.className,
              label: env ? t(($) => $.run.runnerOption, { name: r.className, count: counts.get(r.className) ?? 0 }) : r.className,
            })),
          ]}
          trigger={<TriggerText>{runner ? short(runner.className) : t(($) => $.run.anyRunner)}</TriggerText>}
        />
        {env && (
          <span className="muted qa-run-hint">
            {t(($) => $.run.runnersInEnv, { related: related.length, total: catalog.runners.length, env })}{' '}
            {related.length < catalog.runners.length && (
              <button type="button" className="btn-link" onClick={() => setShowAll(!showAll)}>
                {showAll ? t(($) => $.run.onlyRelated) : t(($) => $.run.showAll)}
              </button>
            )}
          </span>
        )}
      </div>

      <div className="qa-run-field">
        <span className="muted">{t(($) => $.run.target)}</span>
        {target ? (
          <span className="qa-chip" title={target.path}>
            {target.line ? t(($) => $.run.targetScenario, { name: target.name, line: target.line }) : target.name}
            <button type="button" className="btn btn-ghost btn-icon" aria-label={t(($) => $.run.clearTarget)} onClick={onClearTarget}>
              <X size={12} />
            </button>
          </span>
        ) : (
          <span>{chosen ? t(($) => $.run.wholeRunner) : t(($) => $.run.pickHint)}</span>
        )}
      </div>

      {tags.length > 0 && chosen && (
        <div className="qa-run-field">
          <span className="muted">{t(($) => $.catalog.tags)}</span>
          <span className="qa-main">
            {tags.map((tag) => (
              <span key={tag} className="qa-tag">
                {tag}
              </span>
            ))}
          </span>
          {chosen.tags.some((tag) => tag !== '~@ignore') && (
            <label className="qa-check">
              <input type="checkbox" checked={keepRunnerTags} onChange={(e) => onKeepRunnerTags(e.target.checked)} />
              {t(($) => $.run.keepRunnerTags, { tags: chosen.tags.filter((tag) => tag !== '~@ignore').join(' ') })}
            </label>
          )}
        </div>
      )}

      {target && covering.length === 0 && !runner && <p className="qa-run-note qa-run-warn">{t(($) => $.run.noRunnerCovers)}</p>}
      {outside && (
        <p className="qa-run-note qa-run-warn">
          <TriangleAlert size={13} /> {t(($) => $.run.outsideRunner, { runners: covering.map((r) => short(r.className)).join(', ') || '—' })}
        </p>
      )}
      {chosen?.fixedEnv && env && env !== chosen.defaultEnv && (
        <p className="qa-run-note qa-run-warn">
          <TriangleAlert size={13} /> {t(($) => $.run.fixedEnvNote, { env: chosen.defaultEnv })}
        </p>
      )}
      {deduced && <p className="qa-run-note muted">{t(($) => $.run.deducedScope)}</p>}
      {targetReason && (
        <p className="qa-run-note qa-run-warn">
          <TriangleAlert size={13} /> {skipText(targetReason)}
        </p>
      )}

      {command && (
        <>
          <p className={`qa-run-count${count === 0 ? ' qa-run-warn' : ''}`}>{t(($) => $.run.wouldRun, { count })}</p>
          {!agent.unsupported && chosen && (
            <button type="button" className="btn btn-primary qa-run-button" disabled={count === 0 || busy} onClick={run}>
              {busy ? <LoaderCircle size={14} className="qa-spin" /> : <Play size={14} />}{' '}
              {runningHere ? t(($) => $.exec.running) : runningElsewhere ? t(($) => $.exec.busyElsewhere) : t(($) => $.exec.run)}
            </button>
          )}
          {agent.unsupported && <p className="qa-run-note qa-run-warn">{t(($) => $.exec.updateAgent)}</p>}
          {agent.error && <p className="error">{t(($) => $.agentError[agent.error as 'unreachable'])}</p>}
          {!env && !chosen?.fixedEnv && <p className="qa-run-note">{t(($) => $.run.noEnvNote)}</p>}
          <details className="qa-run-copy">
            <summary className="muted">{t(($) => $.run.copyInstead)}</summary>
            <CopyCommand command={command} />
            <p className="qa-run-note muted">{t(($) => $.run.phase3)}</p>
          </details>
        </>
      )}
    </aside>
  );
}
