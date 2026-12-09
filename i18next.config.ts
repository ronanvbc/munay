import { defineConfig, recommendedAcceptedAttributes } from 'i18next-cli';
import { LANGUAGES, SOURCE_LANGUAGE } from './shared/languages';

/**
 * Revisión de los textos de la interfaz (`npm run i18n`, también dentro de `npm run check`):
 *
 * - lint: falla si alguien escribe texto visible directamente en el código (JSX, title,
 *   aria-label, placeholder…) en lugar de usar una clave de src/locales. Lo que aún no se ha
 *   pasado a claves está anotado en i18next-lint-baseline.json y solo puede disminuir: al pasar un
 *   área, se regenera con `npm run i18n:baseline` y el archivo encoge.
 * - status: falla si a algún idioma le falta un texto o si el código usa una clave que no existe.
 *
 * Los errores del servidor se traducen por su código en tiempo de ejecución (errors.json); la
 * prueba src/lib/i18n.test.ts comprueba que cada código tenga texto en todos los idiomas.
 */
export default defineConfig({
  locales: [...LANGUAGES],
  extract: {
    input: ['src/**/*.{ts,tsx}'],
    ignore: ['src/**/*.test.{ts,tsx}'],
    output: 'src/locales/{{language}}/{{namespace}}.json',
    primaryLanguage: SOURCE_LANGUAGE,
    defaultNS: 'common',
    // Claves que se eligen en tiempo de ejecución a partir de un dato (el código de error, la
    // prioridad, el estado de un issue, la pestaña…): el análisis estático no las ve.
    preservePatterns: [
      'errors:*',
      'common:priority.*',
      'common:issueStatus.*',
      'issues:myTasks.tabs.*',
      'agent:suggestions.*',
      'qa:framework.*',
      'qa:catalog.warning.*',
      'qa:catalog.source.*',
      'qa:agentError.*',
      'qa:exec.status.*',
    ],
    indentation: 2,
  },
  lint: {
    // Todas las etiquetas, también los componentes propios (<PageHeader title>, <EmptyState>…): por
    // defecto solo revisa las de HTML y el texto dentro de un componente pasaría sin aviso.
    acceptedTags: 'all',
    // Props de los componentes propios que muestran texto, además de las habituales de HTML.
    acceptedAttributes: [...recommendedAcceptedAttributes, 'label', 'subtitle', 'placeholder', 'title', 'emptyText'],
    // Frases partidas en trozos no se pueden traducir bien (el orden cambia entre idiomas).
    checkConcatenation: 'error',
    checkTranslationPlaceholders: 'error',
  },
});
