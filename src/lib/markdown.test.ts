import { describe, expect, it } from 'vitest';
import { editableSegments, globalOffset, insertBlockLine, joinSegments, parseInline, parseMarkdown, plainText, splitSegments, toggleTask } from './markdown';

describe('markdown', () => {
  it('parses headings, task lists, images and paragraphs', () => {
    const blocks = parseMarkdown('## Pasos\n- [ ] uno\n- [x] dos\n\n![captura](img:abc-1)\n\nTexto **fuerte**');
    expect(blocks.map((b) => b.t)).toEqual(['h', 'ul', 'image', 'p']);
    expect(blocks[1]).toMatchObject({
      items: [
        { checked: false, line: 1 },
        { checked: true, line: 2 },
      ],
    });
    expect(blocks[2]).toEqual({ t: 'image', id: 'abc-1', alt: 'captura' });
  });

  it('keeps only safe link targets', () => {
    expect(parseInline('[ok](https://a.b) [mal](javascript:alert(1))').map((n) => n.t)).toEqual(['link', 'text']);
  });

  it('toggles a task checkbox in the source', () => {
    expect(toggleTask('- [ ] a\n- [x] b', 0)).toBe('- [x] a\n- [x] b');
    expect(toggleTask('- [ ] a\n- [x] b', 1)).toBe('- [ ] a\n- [ ] b');
  });

  it('produces a plain preview without markup or images', () => {
    expect(plainText('## Hola\n![x](img:1)\n- [ ] **tarea**')).toBe('Hola tarea');
  });
  it('reconoce archivos adjuntos en su línea y dentro del texto', () => {
    expect(parseMarkdown('[Informe final.pdf](file:f-1)')).toEqual([{ t: 'file', id: 'f-1', name: 'Informe final.pdf' }]);
    expect(parseInline('ver [datos.xlsx](file:f2) aquí').map((n) => n.t)).toEqual(['text', 'file', 'text']);
    expect(plainText('Mira [datos.xlsx](file:f2)')).toBe('Mira 📎 datos.xlsx');
  });
});

describe('edición por bloques', () => {
  const IMG = '![captura.png](img:a1)';
  const FILE = '[acta.pdf](file:f1)';

  it('dividir y unir devuelve exactamente el mismo texto', () => {
    for (const src of ['', 'hola', `${IMG}`, `a\n${IMG}\nb`, `${IMG}\n${FILE}\n`, `\n\n${IMG}\n\nfin\n`, `- [ ] x\n${FILE}`])
      expect(joinSegments(splitSegments(src))).toBe(src);
  });

  it('las imágenes y archivos son bloques, no texto', () => {
    expect(splitSegments(`Pasos\n${IMG}\n${FILE}\nFin`).map((s) => s.kind)).toEqual(['text', 'image', 'file', 'text']);
  });

  it('siempre hay dónde escribir antes, entre y después de los bloques', () => {
    const segs = editableSegments(`${IMG}\n${FILE}`);
    expect(segs.map((s) => (s.kind === 'text' ? (s.virtual ? 'hueco' : 'texto') : s.kind))).toEqual(['hueco', 'image', 'hueco', 'file', 'hueco']);
    // Los huecos vacíos no se guardan.
    expect(joinSegments(segs)).toBe(`${IMG}\n${FILE}`);
  });

  it('escribir en un hueco lo convierte en texto en su sitio', () => {
    const segs = editableSegments(IMG);
    segs[2] = { kind: 'text', text: 'después' };
    expect(joinSegments(segs)).toBe(`${IMG}\ndespués`);
    const again = editableSegments(`${IMG}\ndespués`);
    expect(again[2]).toMatchObject({ kind: 'text', text: 'después' });
  });

  it('inserta un adjunto en el cursor, siempre en su propia línea', () => {
    const src = 'uno dos';
    const segs = editableSegments(src);
    const at = globalOffset(segs, 0, 3);
    expect(insertBlockLine(src, at, IMG).value).toBe(`uno\n${IMG}\n dos`);
    // En un hueco tras una imagen: debajo de ella, sin líneas en blanco de más.
    const two = `${IMG}\n${FILE}`;
    const off = globalOffset(editableSegments(two), 2, 0);
    expect(insertBlockLine(two, off, '![b](img:b2)').value).toBe(`${IMG}\n![b](img:b2)\n${FILE}`);
    // Al final del todo.
    expect(insertBlockLine('texto', 5, FILE)).toEqual({ value: `texto\n${FILE}`, end: 6 + FILE.length });
  });
});
