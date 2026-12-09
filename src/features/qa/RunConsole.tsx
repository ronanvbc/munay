import { CircleCheck, CircleX, FileText, LoaderCircle, OctagonX, Square, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { QaRunState } from '../../../shared/qaAgent';
import { formatDuration } from '../../lib/format';
import type { AgentRun } from './useAgentRun';

const SHOWN_LINES = 3000;

const ICON = {
  running: <LoaderCircle size={15} className="qa-spin" />,
  passed: <CircleCheck size={15} />,
  failed: <CircleX size={15} />,
  error: <TriangleAlert size={15} />,
  stopped: <OctagonX size={15} />,
} satisfies Record<QaRunState['status'], unknown>;

/** Tiempo transcurrido que se actualiza solo mientras corre. */
function useElapsed(run: QaRunState): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (run.status !== 'running') return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [run.status]);
  return (run.endedAt ?? now) - run.startedAt;
}

/** Ejecución en curso o la última: estado, resumen, qué falló, la salida y el reporte. */
export function RunConsole({ agent, run }: { agent: AgentRun; run: QaRunState }) {
  const { t } = useTranslation('qa');
  const elapsed = useElapsed(run);
  const box = useRef<HTMLPreElement>(null);
  const follow = useRef(true);
  const [open, setOpen] = useState(true);
  const s = run.summary;
  const shown = agent.lines.slice(-SHOWN_LINES);

  // Sigue el final de la salida, salvo que la persona haya subido a leer.
  // biome-ignore lint/correctness/useExhaustiveDependencies: se desplaza cuando llegan líneas.
  useEffect(() => {
    if (follow.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [agent.lines.length, open]);

  return (
    <section className={`qa-console qa-console-${run.status}`} aria-live="polite">
      <header className="qa-console-head">
        <span className="qa-console-status">
          {ICON[run.status]} {t(($) => $.exec.status[run.status])}
        </span>
        <span className="muted">{formatDuration(elapsed)}</span>
        {s.scenarios !== null && (
          <span className="qa-console-summary">{t(($) => $.exec.summary, { scenarios: s.scenarios, passed: s.passed ?? 0, failed: s.failed ?? 0 })}</span>
        )}
        <span className="qa-console-actions">
          {run.status === 'running' && (
            <button type="button" className="btn btn-sm btn-danger" onClick={() => void agent.stop()}>
              <Square size={13} /> {t(($) => $.exec.stop)}
            </button>
          )}
          {run.report && (
            <button type="button" className="btn btn-sm" onClick={() => void agent.openReport()}>
              <FileText size={13} /> {t(($) => $.exec.openReport)}
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(!open)}>
            {open ? t(($) => $.exec.hideLog) : t(($) => $.exec.showLog)}
          </button>
        </span>
      </header>
      <code className="qa-console-command">{run.command}</code>
      {run.status === 'error' && <p className="qa-run-warn">{t(($) => $.exec.errorHint)}</p>}
      {run.failures.length > 0 && (
        <div className="qa-console-failures">
          <strong>{t(($) => $.exec.failures)}</strong>
          <ul>
            {run.failures.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      {open && (
        <>
          {(agent.truncated || agent.lines.length > SHOWN_LINES) && <p className="muted">{t(($) => $.exec.truncated, { lines: SHOWN_LINES })}</p>}
          <pre
            ref={box}
            className="qa-console-log"
            onScroll={(e) => {
              const el = e.currentTarget;
              follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
            }}
          >
            {shown.map((line, i) => (
              <span
                key={i}
                className={
                  /\[ERROR\]|BUILD FAILURE|failed:\s*[1-9]|^\s*>>|Exception/.test(line)
                    ? 'qa-log-error'
                    : /BUILD SUCCESS|passed:/.test(line)
                      ? 'qa-log-ok'
                      : undefined
                }
              >
                {line}
                {'\n'}
              </span>
            ))}
          </pre>
        </>
      )}
    </section>
  );
}
