import { lstat, readdir, readFile, stat } from 'node:fs/promises';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { QA_CATALOG_LIMITS } from '../shared/qaAgent';
import type { ProjectFiles } from './karate';

/** Carpetas que nunca se recorren: compilados, dependencias, control de versiones y editores. */
export const SKIP_DIRS = new Set(['.git', '.svn', '.hg', 'node_modules', 'target', 'build', 'out', 'dist', 'bin', '.gradle', '.idea', '.vscode', '.mvn']);
const MAX_DEPTH = 20;

/** Lo que se puede leer y hasta qué tamaño. Nada más sale del disco (nunca .properties, .env, etc.). */
function readLimit(path: string): number | null {
  const name = path.slice(path.lastIndexOf('/') + 1);
  if (name.endsWith('.feature')) return 512 * 1024;
  if (name.endsWith('.java')) return 256 * 1024;
  if (/^karate-config.*\.js$/.test(name)) return 256 * 1024;
  if (name === 'pom.xml' || name === 'build.gradle' || name === 'build.gradle.kts') return 1024 * 1024;
  if (name === 'munay-qa.json') return 64 * 1024;
  return null;
}

/**
 * Archivo de ambientes (YAML o JSON) que `karate-config.js` carga con `karate.read(...)`. No se
 * listan al recorrer (un proyecto puede tener cientos de JSON de datos): solo se lee el que pide
 * el detector, y de él solo salen nombres de claves, nunca valores.
 */
const ENV_FILE_LIMIT = 256 * 1024;
const isEnvFile = (path: string) => /\.(ya?ml|json)$/i.test(path);

/** Señales de que una carpeta es la raíz de un proyecto (y no, por ejemplo, `C:\` entero). */
const PROJECT_MARKERS = ['pom.xml', 'build.gradle', 'build.gradle.kts', 'package.json', 'munay-qa.json', '.git'];

/** Comprueba la carpeta que escribe la persona antes de vincularla. */
export async function checkFolder(folder: string): Promise<'ok' | 'folderInvalid' | 'folderNotProject'> {
  if (!folder || folder.length > 1000 || !isAbsolute(folder)) return 'folderInvalid';
  const info = await stat(folder).catch(() => null);
  if (!info?.isDirectory()) return 'folderInvalid';
  const names = new Set(await readdir(folder).catch(() => [] as string[]));
  return PROJECT_MARKERS.some((m) => names.has(m)) ? 'ok' : 'folderNotProject';
}

/**
 * Recorre la carpeta (sin seguir enlaces simbólicos, con límite de profundidad y de archivos) y
 * devuelve las rutas relativas con `/`. Leer un archivo solo es posible para los tipos de
 * `readLimit` y siempre dentro de la carpeta.
 */
export async function scanProject(folder: string, now = Date.now()): Promise<ProjectFiles> {
  const root = resolve(folder);
  const files: string[] = [];
  let truncated = false;

  const walk = async (rel: string, depth: number): Promise<void> => {
    if (truncated || depth > MAX_DEPTH) return;
    const entries = await readdir(join(root, rel), { withFileTypes: true }).catch(() => []);
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (files.length >= QA_CATALOG_LIMITS.files) {
        truncated = true;
        return;
      }
      const path = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) await walk(path, depth + 1);
      } else if (e.isFile() && readLimit(path) !== null) files.push(path);
    }
  };
  await walk('', 0);

  const known = new Set(files);
  return {
    folder,
    files,
    truncated,
    now,
    read: async (path) => {
      const listed = known.has(path) ? readLimit(path) : null;
      const limit = listed ?? (isEnvFile(path) ? ENV_FILE_LIMIT : null);
      if (limit === null) return null;
      const full = resolve(root, ...path.split('/'));
      if (!full.startsWith(root + sep)) return null;
      // Sin seguir enlaces simbólicos: el archivo tiene que estar de verdad dentro de la carpeta.
      const info = await lstat(full).catch(() => null);
      if (!info?.isFile()) return null;
      if (info.size > limit) return { tooLarge: true };
      const text = await readFile(full, 'utf8').catch(() => null);
      return text === null ? null : { text };
    },
  };
}
