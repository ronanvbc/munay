import { currentLanguage } from './i18n';

/**
 * Un formateador de `Intl` por idioma, creado la primera vez que se usa en ese idioma (crearlos es
 * caro). Las fechas siguen el idioma de la interfaz, no el del sistema.
 */
function perLanguage<T>(make: (language: string) => T): () => T {
  const cache = new Map<string, T>();
  return () => {
    const language = currentLanguage();
    let formatter = cache.get(language);
    if (!formatter) {
      formatter = make(language);
      cache.set(language, formatter);
    }
    return formatter;
  };
}

const dateTime = perLanguage((l) => new Intl.DateTimeFormat(l, { dateStyle: 'medium', timeStyle: 'short' }));
const shortDate = perLanguage((l) => new Intl.DateTimeFormat(l, { day: 'numeric', month: 'short' }));
const relative = perLanguage((l) => new Intl.RelativeTimeFormat(l, { numeric: 'auto' }));
const orList = perLanguage((l) => new Intl.ListFormat(l, { type: 'disjunction' }));

export const formatDateTime = (ts: number) => dateTime().format(ts);
export const formatShortDate = (ts: number) => shortDate().format(ts);
/** «Ana, Beto o Carla» en el idioma de la interfaz. */
export const formatOrList = (items: string[]) => orList().format(items);

export function formatRelative(ts: number, now = Date.now()): string {
  const seconds = Math.round((ts - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return relative().format(0, 'second');
  if (abs < 3600) return relative().format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return relative().format(Math.round(seconds / 3600), 'hour');
  if (abs < 86400 * 30) return relative().format(Math.round(seconds / 86400), 'day');
  return formatShortDate(ts);
}

/** Hoy (AAAA-MM-DD) en la hora local: con toISOString() era el día UTC (en Lima, mañana a partir de las 19:00). */
export function today(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const dayMonth = perLanguage((l) => new Intl.DateTimeFormat(l, { day: 'numeric', month: 'short' }));
const dayMonthYear = perLanguage((l) => new Intl.DateTimeFormat(l, { day: 'numeric', month: 'short', year: 'numeric' }));

/** «2026-12-15» → «15 dic» (con el año si no es el actual). */
export function formatDay(iso: string, now = new Date()): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return (y === now.getFullYear() ? dayMonth : dayMonthYear)().format(date);
}

const dayWord = perLanguage((l) => new Intl.RelativeTimeFormat(l, { numeric: 'auto' }));
const percent = perLanguage((l) => new Intl.NumberFormat(l, { style: 'percent', maximumFractionDigits: 0 }));

/** Fecha de entrega: «Hoy», «Mañana», «Ayer» o, si no, «15 dic». */
export function formatDueDay(iso: string, now = new Date()): string {
  const [y, m, d] = iso.split('-').map(Number);
  const days = Math.round((new Date(y, m - 1, d).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
  if (Math.abs(days) > 1) return formatDay(iso, now);
  const word = dayWord().format(days, 'day');
  return word.charAt(0).toLocaleUpperCase() + word.slice(1);
}

/** 0.6 → «60 %» (o «60%», según el idioma). */
/** Duración como reloj: `0:07`, `2:05`, `1:02:05`. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export const formatPercent = (fraction: number) => percent().format(fraction);

export function slugify(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'proyecto'
  );
}

/** Lowercase without accents, for forgiving search. */
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const newId = () => crypto.randomUUID();

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

const AVATAR_COLORS = ['#5b5bd6', '#0ea5e9', '#14b8a6', '#22c55e', '#eab308', '#f97316', '#ef4444', '#ec4899', '#8b5cf6'];

export function colorFor(key: string): string {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}
