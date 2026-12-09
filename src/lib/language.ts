import type { Language } from '../../shared/languages';
import type { User } from '../../shared/types';
import { api } from './api';
import { setLanguage } from './i18n';

/** Idioma elegido en una pantalla de acceso, pendiente de guardarse en la cuenta al entrar. */
let chosenBeforeLogin: Language | null = null;

/** Selector de las pantallas de inicio de sesión e instalación: aún no hay cuenta donde guardarlo. */
export function chooseLanguageBeforeLogin(language: Language) {
  chosenBeforeLogin = language;
  setLanguage(language);
}

/** Selector dentro de la app: cambia al instante y lo guarda en la cuenta (la sigue a otros equipos). */
export async function chooseLanguage(language: Language) {
  setLanguage(language);
  await api.patch('/api/me', { language });
}

/**
 * Al tener sesión. Si la persona acaba de elegir idioma en la pantalla de acceso, esa es su elección
 * más reciente y se guarda en su cuenta; si no, manda el idioma de su cuenta (si alguna vez eligió
 * uno). Sin elección en ningún sitio se queda el del navegador.
 */
export function adoptAccountLanguage(user: User) {
  const chosen = chosenBeforeLogin;
  chosenBeforeLogin = null;
  if (chosen) {
    // Guardarlo es una comodidad: si falla, la web ya está en ese idioma y se reintenta al cambiarlo.
    if (chosen !== user.language) api.patch('/api/me', { language: chosen }).catch(() => undefined);
    return;
  }
  if (user.language) setLanguage(user.language);
}
