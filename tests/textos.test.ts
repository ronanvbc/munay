import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Red de seguridad para los textos de la interfaz. `npm run i18n` (i18next-cli lint) revisa el
 * texto de JSX y de props como title o aria-label, pero no ve las cadenas dentro del código
 * (`cond ? 'Sin fecha' : …`, una constante con etiquetas). Esta prueba busca esas cadenas en los
 * archivos del front que ya están pasados a claves: los que no figuran en
 * i18next-lint-baseline.json (los que figuran aún tienen textos pendientes de migrar).
 *
 * Es una heurística: marca cadenas con letras o signos propios del español (á, ñ, ¿, «…), frases
 * con palabras como «de», «sin» o «para», y palabras sueltas típicas de la interfaz («Todos»,
 * «Guardar»). Si marca algo que no es texto visible, se añade a ALLOWED con el motivo.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Cadenas permitidas en archivos ya migrados: archivo → cadenas exactas (con su motivo). */
const ALLOWED: Record<string, string[]> = {
  // Valor de respaldo de una dirección (slug) cuando el nombre no tiene letras: es parte de la URL, no texto.
  'src/lib/format.ts': ['proyecto'],
};

const SPANISH_CHARS = /[áéíóúñÁÉÍÓÚÑ¿¡«»]/;
const STOPWORDS = /(^|\s)(de|del|la|el|los|las|en|por|para|con|sin|un|una|tu|tus|se|al|y|o|no)(\s|$)/i;
const UI_WORDS = new Set([
  'Todos',
  'Todas',
  'Pendientes',
  'Sin',
  'Nuevo',
  'Nueva',
  'Guardar',
  'Cancelar',
  'Eliminar',
  'Cerrar',
  'Crear',
  'Buscar',
  'Añadir',
  'Vence',
  'Proyecto',
  'Proyectos',
  'Tarea',
  'Tareas',
  'Grupo',
  'Grupos',
  'Vista',
  'Vistas',
  'Estado',
  'Etiqueta',
  'Etiquetas',
  'Responsable',
  'Prioridad',
  'Miembros',
  'Comentarios',
  'Actividades',
  'Lista',
  'Tablero',
  'Alguien',
  'Desconocido',
]);

function filesIn(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return filesIn(path);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path.split(sep).join('/')] : [];
  });
}

/** Cadenas de un archivo con su línea, sin comentarios ni imports; de las plantillas, solo la parte fija. */
function stringsOf(source: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  const lineAt = (i: number) => source.slice(0, i).split('\n').length;
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    if (c === '/' && source[i + 1] === '/') {
      i = source.indexOf('\n', i);
      if (i < 0) break;
      continue;
    }
    if (c === '/' && source[i + 1] === '*') {
      i = source.indexOf('*/', i + 2) + 2;
      if (i < 2) break;
      continue;
    }
    // Expresión regular (/…/): se salta entera, puede contener comillas.
    if (c === '/' && /[(,=:[!&|?{};]\s*$|^\s*$|return\s*$/.test(source.slice(source.lastIndexOf('\n', i - 1) + 1, i))) {
      let inClass = false;
      i++;
      while (i < source.length && source[i] !== '\n' && (source[i] !== '/' || inClass)) {
        if (source[i] === '\\') i++;
        else if (source[i] === '[') inClass = true;
        else if (source[i] === ']') inClass = false;
        i++;
      }
      i++;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const start = i;
      let text = '';
      let depth = 0;
      i++;
      while (i < source.length && !(source[i] === c && depth === 0)) {
        if (source[i] === '\\') {
          text += source[i + 1];
          i += 2;
          continue;
        }
        if (c === '`' && source[i] === '$' && source[i + 1] === '{') {
          depth++;
          text += ' ';
          i += 2;
          continue;
        }
        if (depth > 0) {
          if (source[i] === '{') depth++;
          if (source[i] === '}') depth--;
        } else text += source[i];
        i++;
      }
      i++;
      const lineStart = source.lastIndexOf('\n', start) + 1;
      if (!/^\s*(import|export)\b.*\bfrom\b/.test(source.slice(lineStart, source.indexOf('\n', start)))) out.push({ line: lineAt(start), text });
      continue;
    }
    i++;
  }
  return out;
}

const looksSpanish = (text: string) => {
  const t = text.trim();
  return SPANISH_CHARS.test(t) || (/\s/.test(t) && STOPWORDS.test(t)) || UI_WORDS.has(t);
};

describe('textos de la interfaz fuera del JSX', () => {
  const pending = new Set(Object.keys(JSON.parse(readFileSync(join(ROOT, 'i18next-lint-baseline.json'), 'utf8')) as Record<string, unknown>));
  const migrated = filesIn('src').filter((f) => !f.startsWith('src/locales/') && !pending.has(f));

  it('los archivos ya pasados a claves no tienen textos en español escritos en el código', () => {
    const found = migrated.flatMap((file) =>
      stringsOf(readFileSync(join(ROOT, file), 'utf8'))
        .filter((s) => looksSpanish(s.text) && !(ALLOWED[file] ?? []).includes(s.text))
        .map((s) => `${file}:${s.line} → ${JSON.stringify(s.text)}`),
    );
    expect(found).toEqual([]);
  });

  it('la prueba ve las cadenas (no pasa en vacío)', () => {
    expect(migrated.length).toBeGreaterThan(10);
    // biome-ignore lint/suspicious/noTemplateCurlyInString: es código de ejemplo para el analizador, no una plantilla.
    expect(stringsOf("const a = cond ? 'Sin fecha' : `Vence ${x}`; // «comentario»")).toEqual([
      { line: 1, text: 'Sin fecha' },
      { line: 1, text: 'Vence  ' },
    ]);
    expect(stringsOf("const r = /^'(«x»)'$/g; const s = 'Más';")).toEqual([{ line: 1, text: 'Más' }]);
    expect(looksSpanish('Sin fecha')).toBe(true);
    expect(looksSpanish('Vence  ')).toBe(true);
    expect(looksSpanish('btn btn-primary')).toBe(false);
    expect(looksSpanish('todos')).toBe(false);
  });
});
