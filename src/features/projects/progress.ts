import type { Project } from '../../../shared/types';

/** Segmentos de la barra de avance de una tarjeta. */
export const SEGMENTS = 10;

/**
 * Avance de un proyecto según sus issues cerrados.
 * - `empty`: aún no tiene issues.
 * - `idle`: tiene issues y ninguno cerrado.
 * - `started`: alguno cerrado, no todos («En curso»).
 * - `done`: todos cerrados («Completado»).
 */
export interface IssueProgress {
  closed: number;
  total: number;
  /** 0 a 1. */
  fraction: number;
  /** Segmentos encendidos: al menos 1 si hay algo cerrado y nunca todos si falta alguno. */
  filled: number;
  phase: 'empty' | 'idle' | 'started' | 'done';
}

export function issueProgress(project: Pick<Project, 'issues'>): IssueProgress {
  const total = project.issues.length;
  const closed = project.issues.filter((i) => i.status === 'cerrado').length;
  const fraction = total ? closed / total : 0;
  const phase = total === 0 ? 'empty' : closed === 0 ? 'idle' : closed === total ? 'done' : 'started';
  const filled = phase === 'done' ? SEGMENTS : phase === 'started' ? Math.min(SEGMENTS - 1, Math.max(1, Math.round(fraction * SEGMENTS))) : 0;
  return { closed, total, fraction, filled, phase };
}

/** Resumen de una columna: proyectos, issues y qué parte de esos issues está cerrada. */
export function columnTotals(projects: Pick<Project, 'issues'>[]) {
  let issues = 0;
  let closed = 0;
  for (const p of projects) {
    const progress = issueProgress(p);
    issues += progress.total;
    closed += progress.closed;
  }
  return { projects: projects.length, issues, closedFraction: issues ? closed / issues : 0 };
}
