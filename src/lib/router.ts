import { useEffect, useMemo, useState } from 'react';
import { parsePath, shortId, slugify, type PathRoute, type ProjectTab } from '../../shared/routes';
import type { Bootstrap, Id } from '../../shared/types';

/** Página a mostrar, ya resuelta a ids (lo que necesitan los componentes). */
export type Route =
  | { page: 'inbox' }
  | { page: 'mis-tareas' }
  | { page: 'proyectos' }
  | { page: 'agente' }
  | { page: 'vistas' }
  | { page: 'miembros' }
  | { page: 'grupo'; groupId: Id }
  | { page: 'grupo-tareas'; groupId: Id }
  | { page: 'proyecto'; groupId: Id; projectId: Id; tab?: ProjectTab }
  | { page: 'issue'; groupId: Id; projectId: Id; issueId: Id }
  | { page: 'vista'; viewId: Id }
  | { page: 'admin' }
  | { page: 'automatizacion-qa' }
  | { page: 'qa-repo'; repoId: Id }
  /** La dirección no corresponde a nada que puedas ver (no existe o no tienes acceso). */
  | { page: 'sin-acceso'; path: string; what: 'grupo' | 'proyecto' | 'issue' | 'vista' | 'pagina' };

export type LinkData = Pick<Bootstrap, 'groups' | 'views' | 'qaRepos'>;

// ---------- Índice para construir enlaces legibles sin pasar datos a cada componente ----------

interface LinkIndex {
  groupKey: Map<Id, string>;
  project: Map<Id, { name: string }>;
  issue: Map<Id, { key: string; number?: number; title: string }>;
  view: Map<Id, { name: string }>;
  qaRepo: Map<Id, { name: string }>;
}

let index: LinkIndex = { groupKey: new Map(), project: new Map(), issue: new Map(), view: new Map(), qaRepo: new Map() };
let indexed: LinkData | null = null;

/** Lo llama <App> en cada render con los datos actuales (solo reconstruye si cambian). */
export function setLinkData(data: LinkData) {
  if (data === indexed) return;
  indexed = data;
  const next: LinkIndex = { groupKey: new Map(), project: new Map(), issue: new Map(), view: new Map(), qaRepo: new Map() };
  for (const g of data.groups) {
    next.groupKey.set(g.id, g.key);
    for (const p of g.workspace.projects) {
      next.project.set(p.id, { name: p.name });
      for (const i of p.issues) next.issue.set(i.id, { key: g.key, number: i.number, title: i.title });
    }
  }
  for (const v of data.views) next.view.set(v.id, { name: v.name });
  for (const r of data.qaRepos) next.qaRepo.set(r.id, { name: r.name });
  index = next;
}

export function href(r: Route): string {
  switch (r.page) {
    case 'inbox':
    case 'mis-tareas':
    case 'proyectos':
    case 'agente':
    case 'vistas':
    case 'miembros':
    case 'admin':
    case 'automatizacion-qa':
      return `/${r.page}`;
    case 'qa-repo':
      return `/automatizacion-qa/${slugify(index.qaRepo.get(r.repoId)?.name ?? '', 'repositorio')}-${shortId(r.repoId)}`;
    case 'grupo':
      return `/grupo/${encodeURIComponent(index.groupKey.get(r.groupId) || r.groupId)}`;
    case 'grupo-tareas':
      return `/grupo/${encodeURIComponent(index.groupKey.get(r.groupId) || r.groupId)}/tareas`;
    case 'proyecto':
      return `/proyecto/${slugify(index.project.get(r.projectId)?.name ?? '', 'proyecto')}-${shortId(r.projectId)}${r.tab ? `/${r.tab}` : ''}`;
    case 'issue': {
      const i = index.issue.get(r.issueId);
      return i?.key && i.number ? `/issue/${i.key}-${i.number}/${slugify(i.title)}` : `/issue/${encodeURIComponent(r.issueId)}`;
    }
    case 'vista':
      return `/vista/${slugify(index.view.get(r.viewId)?.name ?? '', 'vista')}-${shortId(r.viewId)}`;
    case 'sin-acceso':
      return r.path;
  }
}

/** Convierte una dirección en página, usando solo lo que el usuario puede ver. */
export function resolveRoute(raw: PathRoute, path: string, data: LinkData): Route {
  const denied = (what: Extract<Route, { page: 'sin-acceso' }>['what']): Route => ({ page: 'sin-acceso', path, what });
  const groupBy = (key: string) => data.groups.find((g) => g.key.toUpperCase() === key.toUpperCase() || g.id === key);
  switch (raw.page) {
    case 'grupo': {
      const g = groupBy(raw.key);
      if (!g) return denied('grupo');
      return raw.tab === 'tareas' ? { page: 'grupo-tareas', groupId: g.id } : { page: 'grupo', groupId: g.id };
    }
    case 'proyecto':
      for (const g of data.groups) {
        const p = g.workspace.projects.find((x) => shortId(x.id) === raw.short);
        if (p) return raw.tab ? { page: 'proyecto', groupId: g.id, projectId: p.id, tab: raw.tab } : { page: 'proyecto', groupId: g.id, projectId: p.id };
      }
      return denied('proyecto');
    case 'issue': {
      const g = groupBy(raw.key);
      for (const p of g?.workspace.projects ?? []) {
        const i = p.issues.find((x) => x.number === raw.number);
        if (i) return { page: 'issue', groupId: g!.id, projectId: p.id, issueId: i.id };
      }
      return denied('issue');
    }
    case 'issue-id':
      for (const g of data.groups)
        for (const p of g.workspace.projects)
          if (p.issues.some((i) => i.id === raw.id)) return { page: 'issue', groupId: g.id, projectId: p.id, issueId: raw.id };
      return denied('issue');
    case 'vista': {
      const v = data.views.find((x) => shortId(x.id) === raw.short);
      return v ? { page: 'vista', viewId: v.id } : denied('vista');
    }
    case 'qa-repo': {
      const r = data.qaRepos.find((x) => shortId(x.id) === raw.short);
      return r ? { page: 'qa-repo', repoId: r.id } : denied('pagina');
    }
    case 'desconocida':
      return denied('pagina');
    default:
      return { page: raw.page };
  }
}

/**
 * Enlaces de la versión anterior (`#/grupo/<id>/proyecto/<id>/issue/<id>`): se traducen a una
 * dirección que se resuelve sin necesitar datos.
 */
export function legacyHashPath(hash: string): string | null {
  if (!hash.startsWith('#/')) return null;
  const parts = hash
    .slice(2)
    .split('/')
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    });
  const [a, b, c, d, e, f] = parts;
  if (a === 'grupo' && b && c === 'proyecto' && d && e === 'issue' && f) return `/issue/${encodeURIComponent(f)}`;
  if (a === 'grupo' && b && c === 'proyecto' && d) return `/proyecto/p-${shortId(d)}`;
  if (a === 'grupo' && b && c === 'tareas') return `/grupo/${encodeURIComponent(b)}/tareas`;
  if (a === 'grupo' && b) return `/grupo/${encodeURIComponent(b)}`;
  if (a === 'vista' && b) return `/vista/v-${shortId(b)}`;
  return `/${a ?? 'inbox'}`;
}

// ---------- Navegación (History API) ----------

const NAVIGATE = 'munay:navigate';

function go(path: string, replace = false) {
  if (!replace && path === location.pathname + location.search) return;
  if (replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
  window.dispatchEvent(new Event(NAVIGATE));
}

export const navigate = (r: Route) => go(href(r));

/** Cambia la dirección sin añadir un paso al historial (p. ej. al cambiar de pestaña). */
export const replaceRoute = (r: Route) => go(href(r), true);

/**
 * Los <a href="/..."> internos navegan sin recargar la página. Se respeta abrir en otra pestaña
 * (Ctrl/Cmd/Mayús/clic central) y los enlaces a la API (descargas) o externos.
 */
export function installLinkInterception() {
  window.addEventListener(
    'click',
    (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target || a.hasAttribute('download') || a.origin !== location.origin) return;
      if (!a.getAttribute('href')?.startsWith('/') || a.pathname.startsWith('/api/')) return;
      e.preventDefault();
      go(a.pathname + a.search);
    },
    true,
  );
}

/** Página actual. Corrige la dirección a su forma canónica (p. ej. tras renombrar un proyecto). */
export function useRoute(data: LinkData): Route {
  const [path, setPath] = useState(() => {
    const legacy = legacyHashPath(location.hash);
    if (legacy) history.replaceState(null, '', legacy);
    return location.pathname;
  });

  useEffect(() => {
    const onChange = () => setPath(location.pathname);
    window.addEventListener('popstate', onChange);
    window.addEventListener(NAVIGATE, onChange);
    return () => {
      window.removeEventListener('popstate', onChange);
      window.removeEventListener(NAVIGATE, onChange);
    };
  }, []);

  setLinkData(data);
  const route = useMemo(() => resolveRoute(parsePath(path), path, data), [path, data]);

  useEffect(() => {
    if (route.page === 'sin-acceso') return;
    const canonical = href(route);
    if (canonical !== location.pathname) history.replaceState(null, '', canonical);
  }, [route]);

  return route;
}
