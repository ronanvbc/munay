import { describe, expect, it } from 'vitest';
import type { Issue, Project } from '../../../shared/types';
import { columnTotals, issueProgress } from './progress';

const issues = (closed: number, open: number) =>
  ({
    issues: [...Array.from({ length: closed }, () => ({ status: 'cerrado' })), ...Array.from({ length: open }, () => ({ status: 'abierto' }))] as Issue[],
  }) as Pick<Project, 'issues'>;

describe('issueProgress', () => {
  it('sin issues no hay barra que mostrar', () => {
    expect(issueProgress(issues(0, 0))).toMatchObject({ phase: 'empty', total: 0, filled: 0, fraction: 0 });
  });

  it('con issues y ninguno cerrado: «0 de N», sin segmentos encendidos', () => {
    expect(issueProgress(issues(0, 17))).toMatchObject({ phase: 'idle', closed: 0, total: 17, filled: 0 });
  });

  it('en curso: 4 de 10 cerrados enciende 4 de 10 segmentos', () => {
    expect(issueProgress(issues(4, 6))).toMatchObject({ phase: 'started', closed: 4, total: 10, fraction: 0.4, filled: 4 });
  });

  it('un avance pequeño se ve (1 segmento) y casi terminado no parece terminado (9)', () => {
    expect(issueProgress(issues(1, 56)).filled).toBe(1);
    expect(issueProgress(issues(56, 1)).filled).toBe(9);
  });

  it('todos cerrados: completado, barra llena', () => {
    expect(issueProgress(issues(4, 0))).toMatchObject({ phase: 'done', fraction: 1, filled: 10 });
  });
});

describe('columnTotals', () => {
  it('suma proyectos e issues, y la parte cerrada de esos issues', () => {
    expect(columnTotals([issues(0, 17), issues(4, 6), issues(0, 0)])).toEqual({ projects: 3, issues: 27, closedFraction: 4 / 27 });
  });

  it('una columna vacía no divide entre cero', () => {
    expect(columnTotals([])).toEqual({ projects: 0, issues: 0, closedFraction: 0 });
  });
});
