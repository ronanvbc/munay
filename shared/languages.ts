/**
 * Idiomas de la interfaz. El primero es el idioma original de Munay: si a otro idioma le falta un
 * texto, se muestra en este. Para añadir un idioma: su código aquí y su carpeta en src/locales/
 * con los mismos archivos que la del idioma original (su propio nombre va en common.json →
 * `languageName`, así el selector muestra cada idioma escrito en ese idioma).
 */
export const LANGUAGES = ['es', 'en'] as const;

export type Language = (typeof LANGUAGES)[number];

export const SOURCE_LANGUAGE: Language = LANGUAGES[0];

export const isLanguage = (value: unknown): value is Language => typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);

/**
 * El idioma que mejor encaja con las preferencias del navegador (`navigator.languages`): el primero
 * cuyo idioma base tengamos («es-PE» → «es»). Si ninguno encaja, inglés, que es el que más gente
 * entiende como segunda lengua.
 */
export function pickLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLanguage(base)) return base;
  }
  return 'en';
}
