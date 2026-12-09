import i18next from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../shared/errors';
import { LANGUAGES, SOURCE_LANGUAGE } from '../../shared/languages';
import { ISSUE_STATUSES, PRIORITIES } from '../../shared/logic';
import { NOTIFICATION_CODES } from '../../shared/notify';
import { formatDay } from './format';
import { errorText, resources, setLanguage } from './i18n';

/** Todas las claves de un catálogo, con su texto: `{ login: { title } }` → ['login.title', …]. */
function flatten(tree: object, prefix = ''): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const [key, value] of Object.entries(tree)) {
    if (value && typeof value === 'object') for (const [k, v] of flatten(value, `${prefix}${key}.`)) out.set(k, v);
    else out.set(`${prefix}${key}`, value);
  }
  return out;
}

const placeholders = (text: unknown) => [...String(text).matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]).sort();

const source = resources[SOURCE_LANGUAGE];

describe('catálogos de textos', () => {
  it('cada idioma de la lista tiene catálogos, con las mismas áreas que el original', () => {
    for (const language of LANGUAGES) expect(Object.keys(resources[language]).sort()).toEqual(Object.keys(source).sort());
  });

  for (const language of LANGUAGES.filter((l) => l !== SOURCE_LANGUAGE)) {
    for (const ns of Object.keys(source) as (keyof typeof source)[]) {
      it(`${language}/${ns}.json tiene exactamente las claves del original, sin textos vacíos y con los mismos datos`, () => {
        const original = flatten(source[ns]);
        const translated = flatten(resources[language][ns]);
        expect([...translated.keys()].sort()).toEqual([...original.keys()].sort());
        for (const [key, text] of translated) {
          expect(typeof text === 'string' && text.trim() !== '', `${language}/${ns}: ${key} vacío`).toBe(true);
          expect(placeholders(text), `${language}/${ns}: ${key}`).toEqual(placeholders(original.get(key)));
        }
      });
    }
  }

  it('cada valor que se elige en tiempo de ejecución tiene su texto en todos los idiomas', () => {
    for (const language of LANGUAGES) {
      const { common, inbox } = resources[language];
      expect(
        PRIORITIES.filter((p) => !common.priority[p]),
        `${language}: prioridades`,
      ).toEqual([]);
      expect(
        ISSUE_STATUSES.filter((s) => !common.issueStatus[s]),
        `${language}: estados de issue`,
      ).toEqual([]);
      expect(
        NOTIFICATION_CODES.filter((c) => !inbox.messages[c]),
        `${language}: avisos`,
      ).toEqual([]);
    }
  });

  it('cada código de error del servidor tiene su texto en todos los idiomas', () => {
    for (const language of LANGUAGES) {
      const errors = flatten(resources[language].errors);
      const missing = ERROR_CODES.filter((code) => typeof errors.get(code) !== 'string');
      expect(missing, language).toEqual([]);
    }
  });
});

describe('idioma en uso', () => {
  afterEach(() => setLanguage(SOURCE_LANGUAGE));

  it('traduce los errores con sus datos en el idioma elegido', () => {
    setLanguage('es');
    expect(errorText('auth.tooManyAttempts', { seconds: 30 })).toBe('Demasiados intentos. Espera 30 s.');
    setLanguage('en');
    expect(errorText('auth.tooManyAttempts', { seconds: 30 })).toBe('Too many attempts. Wait 30 s.');
    expect(errorText('auth.invalidCredentials')).toBe('Incorrect username or password.');
  });

  it('las fechas siguen el idioma de la interfaz, no el del sistema', () => {
    const now = new Date(2026, 0, 1);
    setLanguage('es');
    expect(formatDay('2026-12-15', now)).toMatch(/^15 dic/);
    setLanguage('en');
    expect(formatDay('2026-12-15', now)).toBe('Dec 15');
    expect(i18next.language).toBe('en');
  });
});
