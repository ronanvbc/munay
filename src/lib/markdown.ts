/**
 * Small Markdown subset rendered as React elements (never raw HTML): headings, paragraphs, lists,
 * task lists, quotes, code, rules, bold/italic/code/links and images stored as `![alt](img:<id>)`.
 */

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'link'; href: string; c: Inline[] }
  | { t: 'image'; id: string; alt: string }
  | { t: 'file'; id: string; name: string };

interface ListItem {
  /** null for plain items, otherwise the task checkbox state. */
  checked: boolean | null;
  /** Source line, so a task checkbox can be toggled in place. */
  line: number;
  c: Inline[];
}

export type Block =
  | { t: 'h'; level: 1 | 2 | 3; c: Inline[] }
  | { t: 'p'; c: Inline[] }
  | { t: 'ul'; items: ListItem[] }
  | { t: 'ol'; items: ListItem[] }
  | { t: 'quote'; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'hr' }
  | { t: 'image'; id: string; alt: string }
  | { t: 'file'; id: string; name: string };

/*
 * Seguridad del patrón (probado en RichText.security.test.tsx):
 * - Las etiquetas `[...]` no admiten `[` dentro y las direcciones no admiten `(`: así cada intento
 *   de coincidencia se detiene en el siguiente corchete o paréntesis. Sin eso, un texto con miles
 *   de `[` costaba un tiempo cuadrático (100 000 caracteres ≈ 11 s con la pestaña congelada).
 * - La cursiva no puede contener su propio delimitador: con `.+?` un texto de `*a *a *a…`
 *   también era cuadrático, y uno de `_____…` anidaba cursivas sin fin hasta desbordar la pila.
 * - Solo se enlazan http, https y mailto; las imágenes solo pueden ser las subidas (`img:<id>`).
 */
const INLINE =
  /!\[([^[\]]*)\]\(img:([A-Za-z0-9_-]{1,64})\)|\[([^[\]]+)\]\(((?:https?:\/\/|mailto:)[^\s()]+)\)|`([^`]+)`|\*\*(.+?)\*\*|(?<![\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\w)|(?<!\w)_(?!\s)([^_\n]+?)(?<!\s)_(?!\w)|(https?:\/\/[^\s<]*[^\s<.,;:!?)\]'"])|\[([^[\]]+)\]\(file:([A-Za-z0-9_-]{1,64})\)/g;

/** Más allá de esta profundidad (negrita dentro de enlace dentro de…), el resto se muestra tal cual. */
const MAX_DEPTH = 6;

export function parseInline(src: string, depth = 0): Inline[] {
  if (depth > MAX_DEPTH) return src ? [{ t: 'text', v: src }] : [];
  const inner = (v: string) => parseInline(v, depth + 1);
  const out: Inline[] = [];
  let last = 0;
  for (const m of src.matchAll(INLINE)) {
    if (m.index > last) out.push({ t: 'text', v: src.slice(last, m.index) });
    if (m[2]) out.push({ t: 'image', id: m[2], alt: m[1] });
    else if (m[4]) out.push({ t: 'link', href: m[4], c: inner(m[3]) });
    else if (m[5] !== undefined) out.push({ t: 'code', v: m[5] });
    else if (m[6] !== undefined) out.push({ t: 'strong', c: inner(m[6]) });
    else if (m[7] !== undefined || m[8] !== undefined) out.push({ t: 'em', c: inner(m[7] ?? m[8]) });
    else if (m[9]) out.push({ t: 'link', href: m[9], c: [{ t: 'text', v: m[9] }] });
    else if (m[11]) out.push({ t: 'file', id: m[11], name: m[10] });
    last = m.index + m[0].length;
  }
  if (last < src.length) out.push({ t: 'text', v: src.slice(last) });
  return out;
}

const LIST_ITEM = /^\s*(?:([-*+])|(\d+)[.)])\s+(?:\[([ xX])\]\s*)?(.*)$/;
const IMAGE_LINE = /^!\[([^\]]*)\]\(img:([A-Za-z0-9_-]{1,64})\)$/;
const FILE_LINE = /^\[([^\]]+)\]\(file:([A-Za-z0-9_-]{1,64})\)$/;

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ t: 'p', c: parseInline(para.join('\n')) });
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      flush();
      const code: string[] = [];
      while (++i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i]);
      blocks.push({ t: 'code', v: code.join('\n') });
      continue;
    }
    if (!trimmed) {
      flush();
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flush();
      blocks.push({ t: 'h', level: heading[1].length as 1 | 2 | 3, c: parseInline(heading[2]) });
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      flush();
      blocks.push({ t: 'hr' });
      continue;
    }
    const image = IMAGE_LINE.exec(trimmed);
    if (image) {
      flush();
      blocks.push({ t: 'image', id: image[2], alt: image[1] });
      continue;
    }
    const file = FILE_LINE.exec(trimmed);
    if (file) {
      flush();
      blocks.push({ t: 'file', id: file[2], name: file[1] });
      continue;
    }
    if (trimmed.startsWith('>')) {
      flush();
      const quote = [trimmed.replace(/^>\s?/, '')];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('>')) quote.push(lines[++i].trim().replace(/^>\s?/, ''));
      blocks.push({ t: 'quote', c: parseInline(quote.join('\n')) });
      continue;
    }
    const item = LIST_ITEM.exec(line);
    if (item) {
      flush();
      const ordered = item[2] !== undefined;
      const items: ListItem[] = [];
      let j = i;
      for (; j < lines.length; j++) {
        const m = LIST_ITEM.exec(lines[j]);
        if (!m || (m[2] !== undefined) !== ordered) break;
        items.push({ checked: m[3] === undefined ? null : m[3] !== ' ', line: j, c: parseInline(m[4]) });
      }
      i = j - 1;
      blocks.push(ordered ? { t: 'ol', items } : { t: 'ul', items });
      continue;
    }
    para.push(line);
  }
  flush();
  return blocks;
}

/** Flips the task checkbox on a source line. */
export function toggleTask(src: string, line: number): string {
  const lines = src.split('\n');
  lines[line] = lines[line].replace(/\[([ xX])\]/, (_, c: string) => (c === ' ' ? '[x]' : '[ ]'));
  return lines.join('\n');
}

/** Plain-text preview for cards and lists. */
export function plainText(src: string): string {
  return src
    .replace(/!\[[^[\]]*\]\(img:[^\s()]+\)/g, '')
    .replace(/\[([^[\]]+)\]\(file:[^\s()]+\)/g, '📎 $1')
    .replace(/\[([^[\]]+)\]\([^\s()]+\)/g, '$1')
    .replace(/^#{1,3}\s+|^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s*)?|^>\s?/gm, '')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------- Edición por bloques ----------

/**
 * Trozo del texto tal como lo ve el editor: el texto se edita, mientras que las imágenes y los
 * archivos (una línea `![..](img:id)` o `[..](file:id)`) se muestran como bloques visuales, sin
 * enseñar su código.
 */
export type Segment =
  | { kind: 'text'; text: string; virtual?: boolean }
  | { kind: 'image'; id: string; alt: string; line: string }
  | { kind: 'file'; id: string; name: string; line: string };

/** Divide el texto en segmentos. `joinSegments(splitSegments(s)) === s` siempre. */
export function splitSegments(src: string): Segment[] {
  const out: Segment[] = [];
  let text: string[] | null = null;
  for (const line of src.split('\n')) {
    const image = IMAGE_LINE.exec(line.trim());
    const file = image ? null : FILE_LINE.exec(line.trim());
    if (image || file) {
      if (text) out.push({ kind: 'text', text: text.join('\n') });
      text = null;
      out.push(image ? { kind: 'image', id: image[2], alt: image[1], line } : { kind: 'file', id: file![2], name: file![1], line });
    } else (text ??= []).push(line);
  }
  if (text) out.push({ kind: 'text', text: text.join('\n') });
  return out;
}

/**
 * Añade huecos de texto vacíos («virtuales») antes, entre y después de los bloques, para que
 * siempre se pueda escribir alrededor de una imagen. Los virtuales vacíos no se guardan.
 */
export function editableSegments(src: string): Segment[] {
  const real = splitSegments(src);
  const out: Segment[] = [];
  real.forEach((s, i) => {
    if (s.kind !== 'text' && (i === 0 || real[i - 1].kind !== 'text')) out.push({ kind: 'text', text: '', virtual: true });
    out.push(s);
  });
  if (!out.length || out[out.length - 1].kind !== 'text') out.push({ kind: 'text', text: '', virtual: true });
  return out;
}

export function joinSegments(segments: Segment[]): string {
  return segments
    .filter((s) => !(s.kind === 'text' && s.virtual && s.text === ''))
    .map((s) => (s.kind === 'text' ? s.text : s.line))
    .join('\n');
}

/** Posición en el texto completo que corresponde al cursor `caret` del segmento `index`. */
export function globalOffset(segments: Segment[], index: number, caret: number): number {
  let offset = 0;
  let first = true;
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const skipped = s.kind === 'text' && s.virtual && s.text === '';
    if (i === index) {
      if (skipped) return first ? 0 : offset; // fin del bloque anterior: la inserción añade su salto de línea
      return offset + (first ? 0 : 1) + caret;
    }
    if (skipped) continue;
    offset += (first ? 0 : 1) + (s.kind === 'text' ? s.text.length : s.line.length);
    first = false;
  }
  return offset;
}

export const fileExtension = (name: string) => /\.([a-z0-9]{1,8})$/i.exec(name)?.[1].toLowerCase() ?? '';

/**
 * Inserta una línea de bloque (imagen o archivo) en `offset`, siempre en su propia línea.
 * Devuelve el texto nuevo y la posición justo después del bloque (para encadenar varios).
 */
export function insertBlockLine(src: string, offset: number, line: string): { value: string; end: number } {
  const before = src.slice(0, offset);
  const after = src.slice(offset);
  const pre = before && !before.endsWith('\n') ? '\n' : '';
  const post = after === '' || after.startsWith('\n') ? '' : '\n';
  return { value: before + pre + line + post + after, end: before.length + pre.length + line.length };
}
