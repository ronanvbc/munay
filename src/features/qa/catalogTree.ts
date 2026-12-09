import type { QaCatalog, QaFeature } from '../../../shared/qaAgent';
import { fold } from '../../lib/format';

/** Carpeta del árbol del catálogo: sus subcarpetas, sus features y cuánto contiene en total. */
export interface CatalogFolder {
  /** Ruta relativa a la raíz del repositorio ('' = raíz del árbol). */
  path: string;
  name: string;
  /** Nombre visible de `munay-qa.json`, si lo hay. */
  label: string | null;
  folders: CatalogFolder[];
  features: QaFeature[];
  featureCount: number;
  scenarioCount: number;
}

const parent = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');

/**
 * Árbol de carpetas desde `featuresRoot` (lo de fuera cuelga de la raíz con su ruta completa). Las
 * carpetas con una sola subcarpeta y ninguna feature se juntan («gestisaf / M02Clientes»), para no
 * obligar a abrir niveles vacíos.
 */
export function buildCatalogTree(catalog: Pick<QaCatalog, 'featuresRoot' | 'labels'>, features: QaFeature[]): CatalogFolder {
  const root = catalog.featuresRoot.replace(/\/+$/, '');
  const top: CatalogFolder = { path: root, name: root, label: catalog.labels[root] ?? null, folders: [], features: [], featureCount: 0, scenarioCount: 0 };
  const byPath = new Map<string, CatalogFolder>([[root, top]]);

  const folderFor = (path: string): CatalogFolder => {
    const found = byPath.get(path);
    if (found) return found;
    const inside = root === '' || path.startsWith(`${root}/`);
    const owner = inside ? folderFor(parent(path)) : top;
    const name = inside ? path.slice(path.lastIndexOf('/') + 1) : path;
    const folder: CatalogFolder = { path, name, label: catalog.labels[path] ?? null, folders: [], features: [], featureCount: 0, scenarioCount: 0 };
    owner.folders.push(folder);
    byPath.set(path, folder);
    return folder;
  };

  for (const f of features) folderFor(parent(f.path)).features.push(f);

  const finish = (folder: CatalogFolder): CatalogFolder => {
    folder.folders = folder.folders.map(finish).sort((a, b) => a.name.localeCompare(b.name));
    folder.features.sort((a, b) => a.path.localeCompare(b.path));
    folder.featureCount = folder.features.length + folder.folders.reduce((n, c) => n + c.featureCount, 0);
    folder.scenarioCount = folder.features.reduce((n, f) => n + f.scenarios.length, 0) + folder.folders.reduce((n, c) => n + c.scenarioCount, 0);
    // Una carpeta que solo contiene otra carpeta se muestra junto con ella.
    if (folder !== top && folder.features.length === 0 && folder.folders.length === 1 && !folder.label) {
      const only = folder.folders[0];
      return { ...only, name: `${folder.name} / ${only.name}` };
    }
    return folder;
  };
  return finish(top);
}

/** Tags del catálogo con cuántas veces aparecen (en features y escenarios), de más a menos usados. */
export function catalogTags(features: QaFeature[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const f of features) for (const t of [...f.tags, ...f.scenarios.flatMap((s) => s.tags)]) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/**
 * Features que coinciden con el texto y con alguno de los tags elegidos. Si la feature misma
 * coincide (nombre, ruta o un tag suyo), se conservan todos sus escenarios; si no, solo los que
 * coinciden. Un tag de la feature vale para todos sus escenarios (así funciona Karate).
 */
export function filterCatalog(features: QaFeature[], query: string, tags: string[]): QaFeature[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const textOk = (s: string) => words.every((w) => fold(s).includes(w));
  const tagOk = (own: string[]) => tags.length === 0 || own.some((t) => tags.includes(t));
  if (words.length === 0 && tags.length === 0) return features;
  return features.flatMap((f) => {
    const featureText = textOk(`${f.name} ${f.path} ${f.tags.join(' ')}`);
    const scenarios = f.scenarios.filter((s) => (featureText || textOk(`${s.name} ${s.tags.join(' ')}`)) && tagOk([...f.tags, ...s.tags]));
    return scenarios.length > 0 || (featureText && tagOk(f.tags) && f.scenarios.length === 0) ? [{ ...f, scenarios }] : [];
  });
}
