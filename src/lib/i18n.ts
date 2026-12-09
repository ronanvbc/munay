import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { ErrorCode, ErrorParams } from '../../shared/errors';
import { isLanguage, LANGUAGES, pickLanguage, SOURCE_LANGUAGE, type Language } from '../../shared/languages';
import en from '../locales/en';
import es from '../locales/es';
import { readPref, writePref } from './prefs';

/**
 * Textos de la interfaz: un archivo JSON por área (src/locales/<idioma>/<área>.json), con claves en
 * inglés que describen el significado (`login.title`), nunca el texto. El código solo usa claves:
 *
 *   const { t } = useTranslation('auth');
 *   <h1>{t(($) => $.login.title)}</h1>
 *
 * El español es el idioma original y define los tipos: una clave que no existe es un error de
 * compilación, y si a otro idioma le falta una clave también (`satisfies` más abajo).
 */
const source = es;

export const resources = { es, en } satisfies Record<Language, typeof source>;

const NAMESPACES = Object.keys(source) as (keyof typeof source)[];

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: typeof source;
    enableSelector: true;
  }
}

const STORAGE_KEY = 'munay-language';

/** La elección guardada en este navegador o, la primera vez, el idioma del navegador. */
function initialLanguage(): Language {
  const saved = readPref(STORAGE_KEY, '');
  if (isLanguage(saved)) return saved;
  return pickLanguage(typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]));
}

void i18next.use(initReactI18next).init({
  resources,
  lng: initialLanguage(),
  fallbackLng: SOURCE_LANGUAGE,
  supportedLngs: [...LANGUAGES],
  ns: NAMESPACES,
  defaultNS: 'common',
  // Los textos están en el propio paquete: la inicialización termina antes del primer render.
  initAsync: false,
  // React ya escapa lo que pinta; escapar aquí mostraría «&amp;» en vez de «&».
  interpolation: { escapeValue: false },
});

const syncDocument = (language: string) => {
  if (typeof document !== 'undefined') document.documentElement.lang = language;
};
syncDocument(i18next.language);
i18next.on('languageChanged', syncDocument);

export const currentLanguage = (): Language => (isLanguage(i18next.language) ? i18next.language : SOURCE_LANGUAGE);

/** Cambia el idioma al instante (sin recargar) y lo recuerda en este navegador. */
export function setLanguage(language: Language) {
  writePref(STORAGE_KEY, language);
  if (language !== i18next.language) void i18next.changeLanguage(language);
}

/**
 * Texto de un error del servidor en el idioma actual. Los códigos llegan en tiempo de ejecución,
 * así que la clave no se puede comprobar al compilar; lo comprueba la prueba de catálogos, que exige
 * un texto para cada código de shared/errors.ts en todos los idiomas.
 */
export function errorText(code: ErrorCode, params?: ErrorParams): string {
  const t = i18next.getFixedT(null, 'errors') as unknown as (key: string, options?: ErrorParams) => string;
  return t(code, params);
}
