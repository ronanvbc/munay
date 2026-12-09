import { afterEach, describe, expect, it } from 'vitest';
import { SOURCE_LANGUAGE } from '../../../shared/languages';
import { setLanguage } from '../../lib/i18n';
import { notificationNote, notificationText } from './notificationText';

describe('frase de cada aviso', () => {
  afterEach(() => setLanguage(SOURCE_LANGUAGE));

  it('se redacta en el idioma de quien lo lee', () => {
    const n = { text: null, message: { code: 'projectAssigned' as const, who: 'Ana', project: 'Web' } };
    setLanguage('es');
    expect(notificationText(n)).toBe('Ana te asignó el proyecto «Web»');
    setLanguage('en');
    expect(notificationText(n)).toBe('Ana assigned you the project “Web”');
  });

  it('el estado del issue también se traduce', () => {
    const n = { text: null, message: { code: 'issueStatusChanged' as const, who: 'Ana', issue: 'Login', status: 'cerrado' as const } };
    setLanguage('es');
    expect(notificationText(n)).toBe('Ana cambió tu issue «Login» a Cerrado');
    setLanguage('en');
    expect(notificationText(n)).toBe('Ana changed your issue “Login” to Closed');
  });

  it('la solicitud de acceso lleva aparte lo que escribió quien la pide', () => {
    const n = {
      text: null,
      message: { code: 'accessProject' as const, who: 'Ana', username: 'ana', project: 'Web', group: 'General', note: 'Me asignaron una tarea' },
    };
    setLanguage('en');
    expect(notificationText(n)).toBe('Ana (@ana) requests access to the project “Web” (group “General”)');
    expect(notificationNote(n)).toBe('“Me asignaron una tarea”');
    expect(notificationNote({ message: { ...n.message, note: null } })).toBeNull();
  });

  it('los avisos antiguos (solo texto) se muestran tal cual', () => {
    setLanguage('en');
    expect(notificationText({ text: 'Ana te asignó el proyecto «Web»', message: null })).toBe('Ana te asignó el proyecto «Web»');
    expect(notificationNote({ message: null })).toBeNull();
  });
});
