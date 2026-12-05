import { describe, expect, it } from 'vitest';
import { NOTIFICATION_CODES, parseNotificationMessage } from './notify';

describe('mensajes de los avisos', () => {
  it('lee de vuelta lo que se guardó, para cada código', () => {
    const samples = [
      { code: 'projectAssigned', who: 'Ana', project: 'Web' },
      { code: 'issueStatusChanged', who: 'Ana', issue: 'Login', status: 'en_progreso' },
      { code: 'accessGroup', who: 'Ana', username: 'ana', group: 'General', note: null },
      { code: 'accessIssue', who: 'Ana', username: 'ana', key: 'GEN-3', issue: 'Login', group: 'General', note: 'Me la asignaron' },
    ];
    for (const m of samples) expect(parseNotificationMessage(JSON.stringify(m))).toEqual(m);
  });

  it('se queda solo con los datos de su código', () => {
    expect(parseNotificationMessage(JSON.stringify({ code: 'projectAssigned', who: 'Ana', project: 'Web', extra: '<script>' }))).toEqual({
      code: 'projectAssigned',
      who: 'Ana',
      project: 'Web',
    });
  });

  it('lo que no entiende es null (la web muestra entonces el texto antiguo)', () => {
    for (const bad of [
      null,
      '',
      'no es json',
      '42',
      JSON.stringify({ code: 'inventado', who: 'Ana' }),
      JSON.stringify({ code: 'toString' }),
      JSON.stringify({ code: 'projectAssigned', who: 'Ana' }),
      JSON.stringify({ code: 'projectAssigned', who: 7, project: 'Web' }),
      JSON.stringify({ code: 'issueStatusChanged', who: 'Ana', issue: 'X', status: 'perdido' }),
      JSON.stringify({ code: 'projectMoved', who: 'Ana', project: 'Web', state: null }),
    ])
      expect(parseNotificationMessage(bad)).toBeNull();
  });

  it('hay una lista con todos los códigos', () => {
    expect(NOTIFICATION_CODES).toContain('projectAssigned');
    expect(NOTIFICATION_CODES).toContain('accessProjectIssue');
    expect(new Set(NOTIFICATION_CODES).size).toBe(NOTIFICATION_CODES.length);
  });
});
