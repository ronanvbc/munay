import { execFile } from 'node:child_process';
import { copyFile, lstat, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { QA_CONFIG_KEY, QA_CONFIG_LIMITS, type QaConfigFile, type QaConfigKey, type QaGitStatus, type QaLocalConfig } from '../shared/qaAgent';
import { SKIP_DIRS } from './scan';

/**
 * Configuración local de las pruebas (`local.properties`, `.env`…): el archivo con usuarios,
 * contraseñas y conexiones que cada persona rellena y que NO se sube a git.
 *
 * Qué archivos: los que el propio proyecto declara con una plantilla junto a él
 * (`local.properties.example`, `.env.example`, `.sample`, `.template`, `.dist`). De la plantilla
 * salen las claves, sus comentarios y cuáles son opcionales.
 *
 * Reglas de seguridad:
 *   - Las claves secretas (contraseñas, tokens, claves) se escriben pero NUNCA se devuelven.
 *   - Solo se escribe si git ignora el archivo (o si la carpeta no es un repositorio git): así no
 *     se termina subiendo una contraseña por error.
 *   - Se conserva el archivo tal cual (comentarios, orden, codificación) salvo las líneas tocadas.
 */

export class ConfigError extends Error {
  constructor(public code: 'configNotFound' | 'configNotIgnored' | 'invalidKey' | 'badRequest') {
    super(code);
  }
}

const TEMPLATE = /^((?:.+\.properties)|(?:\.env)|(?:.+\.env))\.(?:example|sample|template|dist)$/i;
const MAX_DEPTH = 4;
const FILE_LIMIT = 256 * 1024;
const SECRET = /(pass(word)?|pwd|secret|token|api[-_.]?key|private[-_.]?key|credential|[._-]key$)/i;

/** ¿Parece un secreto? Por el nombre de la clave: `db.password`, `API_TOKEN`, `empresa.key`… */
export const isSecretKey = (key: string) => SECRET.test(key);

interface Found {
  path: string;
  template: string;
  format: 'properties' | 'env';
}

/** Plantillas de configuración del proyecto (hasta 4 niveles, sin entrar en compilados ni dependencias). */
async function findConfigFiles(root: string): Promise<Found[]> {
  const out: Found[] = [];
  const walk = async (rel: string, depth: number): Promise<void> => {
    if (depth > MAX_DEPTH || out.length >= QA_CONFIG_LIMITS.files) return;
    const entries = await readdir(join(root, rel), { withFileTypes: true }).catch(() => []);
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const path = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) await walk(path, depth + 1);
        continue;
      }
      const m = TEMPLATE.exec(e.name);
      if (!m || !e.isFile() || out.length >= QA_CONFIG_LIMITS.files) continue;
      out.push({ path: rel ? `${rel}/${m[1]}` : m[1], template: path, format: /\.properties$/i.test(m[1]) ? 'properties' : 'env' });
    }
  };
  await walk('', 0);
  return out;
}

// ---------- Lectura y escritura de líneas (sin perder nada del archivo) ----------

interface Entry {
  key: string;
  value: string;
  /** Primera y última línea física (una línea `\` al final continúa en la siguiente). */
  start: number;
  end: number;
  /** Comentada en el archivo: `# clave=valor`. */
  commented: boolean;
  description: string;
}

/** Valor de Java properties: `\uXXXX`, `\t`, `\n`… y `\x` → x. */
function unescapeProperties(v: string): string {
  return v.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_, c: string) => {
    if (c.length === 5) return String.fromCharCode(Number.parseInt(c.slice(1), 16));
    return ({ t: '\t', n: '\n', r: '\r', f: '\f' } as Record<string, string>)[c] ?? c;
  });
}

/** Al revés: lo que no es ASCII imprimible va como `\uXXXX` (Java lee estos archivos en ISO-8859-1). */
export function escapeProperties(v: string): string {
  let out = '';
  for (let i = 0; i < v.length; i++) {
    const ch = v[i];
    const code = v.charCodeAt(i);
    if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (ch === '\f') out += '\\f';
    else if (code < 0x20 || code > 0x7e) out += `\\u${code.toString(16).padStart(4, '0')}`;
    else out += ch;
  }
  return out.startsWith(' ') ? `\\${out}` : out;
}

const endsContinued = (line: string) => (/(\\+)$/.exec(line)?.[1].length ?? 0) % 2 === 1;
const cleanComment = (line: string) =>
  line
    .replace(/^\s*[#!]+\s?/, '')
    .replace(/[─═━-]{2,}/g, '')
    .trim();

/** Claves de un archivo `.properties` o `.env`, con dónde están y el comentario que las precede. */
export function parseConfig(text: string, format: 'properties' | 'env'): Entry[] {
  const lines = text.split(/\r?\n/);
  const entries: Entry[] = [];
  let description: string[] = [];
  let lastWasKey = false;
  // Solo `# clave=valor` (con `=`): «# Nota: texto» es un comentario, no una clave.
  const commentedKey =
    format === 'properties' ? /^\s*[#!]\s*([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s?(.*)$/ : /^\s*#\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=(.*)$/;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) {
      description = [];
      lastWasKey = false;
      continue;
    }
    const commented = commentedKey.exec(line);
    if (commented) {
      entries.push({ key: commented[1], value: readValue(commented[2], format), start: i, end: i, commented: true, description: description.join(' ') });
      lastWasKey = true;
      continue;
    }
    if (/^\s*[#!]/.test(line)) {
      // Un comentario tras unas claves empieza otro bloque de descripción.
      if (lastWasKey) description = [];
      const text = cleanComment(line);
      if (text && description.join(' ').length < 600) description.push(text);
      lastWasKey = false;
      continue;
    }
    let end = i;
    let logical = line;
    if (format === 'properties')
      while (endsContinued(lines[end]) && end + 1 < lines.length) {
        end++;
        logical = logical.slice(0, -1) + lines[end].replace(/^\s+/, '');
      }
    const m =
      format === 'properties'
        ? /^\s*((?:[^\s=:\\]|\\.)+)\s*[=:\s]\s*(.*)$|^\s*((?:[^\s=:\\]|\\.)+)\s*$/.exec(logical)
        : /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=(.*)$/.exec(logical);
    if (m) {
      const key = format === 'properties' ? unescapeProperties(m[1] ?? m[3]) : m[1];
      entries.push({ key, value: readValue(m[2] ?? '', format), start: i, end, commented: false, description: description.join(' ') });
      lastWasKey = true;
    }
    i = end;
  }
  return entries;
}

function readValue(raw: string, format: 'properties' | 'env'): string {
  if (format === 'properties') return unescapeProperties(raw.replace(/^\s+/, ''));
  const v = raw.trim();
  if (v.startsWith('"')) {
    const m = /^"((?:[^"\\]|\\.)*)"/.exec(v);
    return m ? m[1].replace(/\\n/g, '\n').replace(/\\(.)/g, '$1') : v;
  }
  if (v.startsWith("'")) return /^'([^']*)'/.exec(v)?.[1] ?? v;
  return v.replace(/\s+#.*$/, '');
}

function writeLine(key: string, value: string, format: 'properties' | 'env'): string {
  if (format === 'properties') return `${key}=${escapeProperties(value)}`;
  if (/^[A-Za-z0-9_./:@+,-]*$/.test(value)) return `${key}=${value}`;
  if (!value.includes("'") && !/[\r\n]/.test(value)) return `${key}='${value}'`;
  return `${key}="${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n').replace(/\$/g, '\\$')}"`;
}

/** La clave existente más parecida: más tramos finales en común y, si no, el mismo primer tramo. */
function closestEntry(entries: Entry[], key: string): Entry | null {
  const parts = key.split('.');
  let best: Entry | null = null;
  let bestScore = 0;
  for (const e of entries) {
    const other = e.key.split('.');
    let suffix = 0;
    while (suffix < Math.min(parts.length, other.length) - 1 && parts[parts.length - 1 - suffix] === other[other.length - 1 - suffix]) suffix++;
    const score = suffix >= 2 ? 10 + suffix : parts.length > 1 && other[0] === parts[0] ? 1 : 0;
    if (score > 0 && score >= bestScore) {
      best = e;
      bestScore = score;
    }
  }
  return best;
}

/** Aplica cambios a un texto de configuración tocando solo las líneas de esas claves. */
export function applyChanges(text: string, format: 'properties' | 'env', set: Record<string, string>, remove: string[]): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  let lines = text.split(/\r?\n/);
  const active = (key: string) => parseConfig(lines.join('\n'), format).find((e) => e.key === key && !e.commented);
  for (const key of remove) {
    const e = active(key);
    if (e) lines = [...lines.slice(0, e.start), ...lines.slice(e.end + 1)];
  }
  for (const [key, value] of Object.entries(set)) {
    const line = writeLine(key, value, format);
    const e = active(key) ?? parseConfig(lines.join('\n'), format).find((x) => x.key === key && x.commented);
    if (e) lines = [...lines.slice(0, e.start), line, ...lines.slice(e.end + 1)];
    else {
      // Junto a su familia (`victor.app.user` tras `qa.app.user`; `app.x` tras otras `app.*`);
      // si no tiene, al final, antes de las líneas vacías del cierre.
      const near = closestEntry(
        parseConfig(lines.join('\n'), format).filter((x) => !x.commented),
        key,
      );
      let at = near ? near.end + 1 : lines.length;
      if (!near) while (at > 0 && lines[at - 1] === '') at--;
      lines = [...lines.slice(0, at), line, ...lines.slice(at)];
    }
  }
  let out = lines.join(eol);
  if (!out.endsWith(eol)) out += eol;
  return out;
}

// ---------- Disco y git ----------

/** Texto del archivo sin perder bytes: Java lee `.properties` en ISO-8859-1; los `.env`, en UTF-8. */
const encodingOf = (format: 'properties' | 'env'): BufferEncoding => (format === 'properties' ? 'latin1' : 'utf8');

/** La plantilla para mostrar sus comentarios: UTF-8 si lo es (lo habitual), si no ISO-8859-1. */
function decodeForDisplay(buf: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return buf.toString('latin1');
  }
}

/** Ruta dentro de la carpeta, sin enlaces simbólicos. null si se sale o si es un enlace. */
async function safePath(root: string, rel: string): Promise<string | null> {
  const full = resolve(root, ...rel.split('/'));
  if (!full.startsWith(resolve(root) + sep)) return null;
  const info = await lstat(full).catch(() => null);
  if (info?.isSymbolicLink()) return null;
  return full;
}

async function readSmall(full: string): Promise<Buffer | null> {
  const info = await stat(full).catch(() => null);
  if (!info?.isFile() || info.size > FILE_LIMIT) return null;
  return readFile(full).catch(() => null);
}

/** ¿Git ignora el archivo? Un archivo ya subido (tracked) no está ignorado aunque figure en .gitignore. */
function gitStatus(root: string, rel: string): Promise<QaGitStatus> {
  return new Promise((done) => {
    execFile('git', ['-C', root, 'check-ignore', '-q', '--', rel], { timeout: 5000, windowsHide: true }, (err) => {
      if (!err) return done('ignored');
      const code = (err as { code?: unknown }).code;
      if (code === 1) return done('notIgnored');
      if (code === 128) return done('noGit');
      // Sin git instalado: solo es seguro escribir si la carpeta no es un repositorio.
      void stat(join(root, '.git')).then(
        () => done('unknown'),
        () => done('noGit'),
      );
    });
  });
}

const writable = (git: QaGitStatus) => git === 'ignored' || git === 'noGit';

/** Estado de cada archivo de configuración: claves de la plantilla y del archivo, sin valores secretos. */
export async function readLocalConfig(root: string, previousFolder?: string): Promise<QaLocalConfig> {
  const files: QaConfigFile[] = [];
  for (const found of await findConfigFiles(root)) {
    const templatePath = await safePath(root, found.template);
    const templateBuf = templatePath ? await readSmall(templatePath) : null;
    if (!templateBuf) continue;
    const template = parseConfig(decodeForDisplay(templateBuf), found.format);
    const templateValues = new Map(parseConfig(templateBuf.toString(encodingOf(found.format)), found.format).map((e) => [e.key, e]));
    const targetPath = await safePath(root, found.path);
    const targetBuf = targetPath ? await readSmall(targetPath) : null;
    const target = targetBuf ? parseConfig(targetBuf.toString(encodingOf(found.format)), found.format).filter((e) => !e.commented) : [];
    const current = new Map(target.map((e) => [e.key, e.value]));

    const keys: QaConfigKey[] = [];
    const seen = new Set<string>();
    const add = (key: string, description: string, optional: boolean, inTemplate: boolean) => {
      if (seen.has(key) || !QA_CONFIG_KEY.test(key) || keys.length >= QA_CONFIG_LIMITS.keys) return;
      seen.add(key);
      const value = current.get(key);
      const secret = isSecretKey(key);
      const example = templateValues.get(key);
      const set = value !== undefined && value !== '';
      keys.push({
        key,
        description: description.slice(0, 1000),
        optional,
        secret,
        set,
        placeholder: set && example !== undefined && !example.commented && example.value !== '' && example.value === value,
        value: secret || value === undefined ? null : value.slice(0, QA_CONFIG_LIMITS.value),
        inTemplate,
      });
    };
    // Si la plantilla tiene la clave activa y también comentada (p. ej. un ejemplo en la cabecera),
    // manda la activa: su posición y su comentario.
    const chosen = new Map<string, (typeof template)[number]>();
    for (const e of template) if (!chosen.has(e.key) || (chosen.get(e.key)?.commented && !e.commented)) chosen.set(e.key, e);
    for (const e of [...chosen.values()].sort((a, b) => a.start - b.start)) add(e.key, e.description, e.commented, true);
    for (const e of target) add(e.key, '', true, false);

    let copyFrom: string | null = null;
    if (!targetBuf && previousFolder) {
      const prev = await safePath(previousFolder, found.path);
      if (prev && (await readSmall(prev))) copyFrom = previousFolder;
    }
    files.push({
      path: found.path,
      template: found.template,
      format: found.format,
      exists: targetBuf !== null,
      git: await gitStatus(root, found.path),
      keys,
      copyFrom,
    });
  }
  return { files };
}

/** Escritura atómica: un corte a mitad no deja el archivo a medias. */
async function atomicWrite(full: string, data: Buffer): Promise<void> {
  const tmp = `${full}.munay-tmp`;
  await writeFile(tmp, data);
  await rename(tmp, full);
}

/** Guarda valores (y quita claves). Si el archivo no existe, se crea copiando la plantilla. */
export async function writeLocalConfig(root: string, file: string, set: Record<string, string>, remove: string[]): Promise<void> {
  const found = (await findConfigFiles(root)).find((f) => f.path === file);
  if (!found) throw new ConfigError('configNotFound');
  for (const key of [...Object.keys(set), ...remove]) if (!QA_CONFIG_KEY.test(key)) throw new ConfigError('invalidKey');
  for (const v of Object.values(set)) if (typeof v !== 'string' || v.length > QA_CONFIG_LIMITS.value || v.includes('\0')) throw new ConfigError('badRequest');
  if (!writable(await gitStatus(root, found.path))) throw new ConfigError('configNotIgnored');
  const target = await safePath(root, found.path);
  const template = await safePath(root, found.template);
  if (!target || !template) throw new ConfigError('configNotFound');
  const enc = encodingOf(found.format);
  const exists = await stat(target).then(
    (s) => s.isFile(),
    () => false,
  );
  const base = exists ? await readSmall(target) : await readSmall(template);
  if (!base) throw new ConfigError('configNotFound');
  await atomicWrite(target, Buffer.from(applyChanges(base.toString(enc), found.format, set, remove), enc));
}

/** Copia el archivo desde la carpeta vinculada antes (al volver a clonar en otra carpeta). */
export async function copyLocalConfig(root: string, previousFolder: string, file: string): Promise<void> {
  const found = (await findConfigFiles(root)).find((f) => f.path === file);
  if (!found) throw new ConfigError('configNotFound');
  if (!writable(await gitStatus(root, found.path))) throw new ConfigError('configNotIgnored');
  const from = await safePath(previousFolder, found.path);
  const to = await safePath(root, found.path);
  if (!from || !to || !(await readSmall(from))) throw new ConfigError('configNotFound');
  if (
    await stat(to).then(
      () => true,
      () => false,
    )
  )
    throw new ConfigError('badRequest');
  await copyFile(from, to);
}
