import { useCallback, useEffect, useRef, useState } from 'react';
import { QA_RUN_LIMITS, type QaRunRequest, type QaRunState } from '../../../shared/qaAgent';
import { AgentError, agentRunLog, openAgentReport, startAgentRun, stopAgentRun } from '../../lib/qaAgent';

type ErrorCode = AgentError['code'];
const errorCode = (e: unknown): ErrorCode => (e instanceof AgentError ? e.code : 'invalidResponse');
const POLL_MS = 1000;

export interface AgentRun {
  /** El agente no sabe ejecutar (versión anterior a la Fase 3). */
  unsupported: boolean;
  run: QaRunState | null;
  lines: string[];
  /** Se descartaron líneas antiguas (salida muy larga). */
  truncated: boolean;
  error: ErrorCode | null;
  start: (request: QaRunRequest) => Promise<void>;
  stop: () => Promise<void>;
  openReport: () => Promise<void>;
}

/**
 * La ejecución del agente: la última (aunque sea de otra pestaña o de otro repositorio) y su salida.
 * Mientras corre se consulta cada segundo; terminada, no se consulta más.
 */
export function useAgentRun(repoId: string): AgentRun {
  const [run, setRun] = useState<QaRunState | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const next = useRef(0);
  const runId = useRef<string | null>(null);
  const timer = useRef<number | null>(null);
  const alive = useRef(true);

  const poll = useCallback(async () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    try {
      let log = await agentRunLog(next.current);
      // Otra ejecución empezó: se lee desde su principio.
      if (log.run && log.run.id !== runId.current) {
        runId.current = log.run.id;
        next.current = 0;
        setLines([]);
        setTruncated(false);
        log = await agentRunLog(0);
      }
      if (!alive.current) return;
      setRun(log.run);
      if (log.first > next.current) setTruncated(true);
      if (log.lines.length > 0) setLines((prev) => [...prev, ...log.lines].slice(-QA_RUN_LIMITS.keptLines));
      next.current = log.next;
      // Si quedan líneas por leer, enseguida; si sigue corriendo, en un segundo.
      if (log.lines.length >= QA_RUN_LIMITS.pageLines) timer.current = window.setTimeout(() => void poll(), 0);
      else if (log.run?.status === 'running') timer.current = window.setTimeout(() => void poll(), POLL_MS);
    } catch (e) {
      if (!alive.current) return;
      if (e instanceof AgentError && e.code === 'notFound') setUnsupported(true);
      else if (run?.status === 'running') timer.current = window.setTimeout(() => void poll(), POLL_MS * 3);
    }
  }, [run?.status]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al abrir; después la consulta se programa sola.
  useEffect(() => {
    alive.current = true;
    void poll();
    return () => {
      alive.current = false;
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await poll();
    } catch (e) {
      setError(errorCode(e));
    }
  };

  return {
    unsupported,
    run,
    lines,
    truncated,
    error,
    start: (request) => act(() => startAgentRun(repoId, request)),
    stop: () => act(stopAgentRun),
    openReport: () => act(openAgentReport),
  };
}
