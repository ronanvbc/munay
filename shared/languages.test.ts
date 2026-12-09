import { describe, expect, it } from 'vitest';
import { isLanguage, LANGUAGES, pickLanguage, SOURCE_LANGUAGE } from './languages';

describe('idiomas de la interfaz', () => {
  it('el idioma original es el español y está en la lista', () => {
    expect(SOURCE_LANGUAGE).toBe('es');
    expect(LANGUAGES).toContain(SOURCE_LANGUAGE);
  });

  it('solo acepta los códigos de la lista', () => {
    expect(isLanguage('es')).toBe(true);
    expect(isLanguage('en')).toBe(true);
    expect(isLanguage('fr')).toBe(false);
    expect(isLanguage('ES')).toBe(false);
    expect(isLanguage(null)).toBe(false);
    expect(isLanguage({ toString: () => 'es' })).toBe(false);
  });

  it('elige por el idioma base del navegador, en el orden que prefiere la persona', () => {
    expect(pickLanguage(['es-PE', 'en-US'])).toBe('es');
    expect(pickLanguage(['en-GB', 'es'])).toBe('en');
    expect(pickLanguage(['fr-FR', 'ES-mx'])).toBe('es');
  });

  it('sin coincidencias (o sin datos del navegador) usa inglés', () => {
    expect(pickLanguage(['fr-FR', 'de'])).toBe('en');
    expect(pickLanguage([])).toBe('en');
  });
});
