import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isLanguage, LANGUAGES, type Language } from '../../shared/languages';

/**
 * Selector de idioma normal (un desplegable). Cada idioma aparece escrito en ese idioma
 * («Español», «English»), así quien no entiende el idioma actual reconoce el suyo.
 */
export function LanguageSelect({ onChange, className, showLabel }: { onChange: (language: Language) => void; className?: string; showLabel?: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <label className={`lang-select${className ? ` ${className}` : ''}`}>
      <Languages size={15} aria-hidden="true" />
      {/* Sin etiqueta visible (pantallas de acceso) la leen igualmente los lectores de pantalla. */}
      <span className={showLabel ? undefined : 'sr-only'}>{t(($) => $.language.label)}</span>
      <select
        value={i18n.resolvedLanguage}
        onChange={(e) => {
          if (isLanguage(e.target.value)) onChange(e.target.value);
        }}
      >
        {LANGUAGES.map((language) => (
          <option key={language} value={language} lang={language}>
            {t(($) => $.languageName, { lng: language })}
          </option>
        ))}
      </select>
    </label>
  );
}
