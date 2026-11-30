import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parseInline, parseMarkdown, plainText, type Block, type Inline } from '../../lib/markdown';
import { Markdown } from './RichText';

/**
 * Pruebas de ataque contra el Markdown: lo que escribe una persona se muestra a las demás, así
 * que un texto malicioso no debe poder ejecutar código (XSS), sacar a nadie de la aplicación con
 * un enlace peligroso ni colgar la pestaña con un texto preparado para ser lento.
 */

const html = (source: string) => renderToStaticMarkup(<Markdown source={source} />);

/** Todos los `href` y `src` que acaban en la página. */
function urlsIn(markup: string): string[] {
  return [...markup.matchAll(/\s(?:href|src)="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
}

/** Nombres de atributo de todas las etiquetas generadas (sin mirar dentro de los valores entre comillas). */
function attributesIn(markup: string): string[] {
  return [...markup.matchAll(/<[a-z][^>]*>/gi)].flatMap((tag) =>
    [...tag[0].replace(/"[^"]*"/g, '""').matchAll(/\s([a-z-:]+)=/gi)].map((m) => m[1].toLowerCase()),
  );
}

/** Etiquetas que el render no debe producir nunca. Los iconos de lucide (`<svg class="lucide …">`) y la casilla de las tareas sí son nuestros. */
function forbiddenTags(markup: string): string[] {
  return [...markup.matchAll(/<(script|iframe|object|embed|svg|math|style|link|meta|base|form|input)\b[^>]*>/gi)]
    .map((m) => m[0])
    .filter((tag) => !/^<svg\b[^>]*class="lucide /.test(tag) && !/^<input type="checkbox"/.test(tag));
}

const SAFE_URL = /^(https?:\/\/|mailto:|\/api\/(images|files)\/[A-Za-z0-9_-]+(\?descargar=1)?$)/;

/** Textos con los que se intenta romper el render. */
const ATAQUES = [
  // HTML crudo
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '<svg onload=alert(1)>',
  '<iframe src="javascript:alert(1)"></iframe>',
  '<a href="javascript:alert(1)">clic</a>',
  '<style>body{display:none}</style>',
  // Esquemas peligrosos en enlaces
  '[clic](javascript:alert(1))',
  '[clic](JAVASCRIPT:alert(1))',
  '[clic](JaVaScRiPt:alert(1))',
  '[clic](java\tscript:alert(1))',
  '[clic](&#106;avascript:alert(1))',
  '[clic](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
  '[clic](vbscript:msgbox(1))',
  '[clic](file:///etc/passwd)',
  '[clic](//evil.example/x)',
  '[clic]( javascript:alert(1))',
  '[[anidado](javascript:alert(1))](https://ok.example)',
  'javascript:alert(1)',
  // Romper el atributo
  '[clic](https://a.example" onmouseover="alert(1))',
  "[clic](https://a.example' onmouseover='alert(1))",
  'https://a.example/"onmouseover=alert(1)//',
  'https://a.example/<script>alert(1)</script>',
  '[clic](https://a.example/"><script>alert(1)</script>)',
  // Imágenes y adjuntos
  '![x](img:../../api/admin/users)',
  '![x](img:abc" onerror="alert(1))',
  '![" onerror="alert(1)](img:abc)',
  '![<img src=x onerror=alert(1)>](img:abc)',
  '![x](javascript:alert(1))',
  '![x](https://tracker.example/pixel.gif)',
  '[<img src=x onerror=alert(1)>.pdf](file:f1)',
  '[a.pdf](file:../../etc/passwd)',
  '[a.pdf](file:f1" download="x)',
  // Código, menciones y listas
  '```\n</code><script>alert(1)</script>\n```',
  '`</code><script>alert(1)</script>`',
  '@<script>alert(1)</script>',
  '- [ ] <img src=x onerror=alert(1)>',
  '> <script>alert(1)</script>',
  '# <script>alert(1)</script>',
  // Unicode engañoso
  '[https://banco.example](https://evil.example)',
  'https://evil.example/\u202Egpj.exe',
];

describe('Markdown: pruebas de ataque (XSS)', () => {
  it.each(ATAQUES)('no genera etiquetas ni atributos peligrosos: %s', (source) => {
    const out = html(source);
    expect(forbiddenTags(out)).toEqual([]);
    expect(attributesIn(out).filter((a) => a.startsWith('on') || a === 'style' || a === 'srcdoc' || a === 'formaction')).toEqual([]);
    for (const url of urlsIn(out)) expect(url).toMatch(SAFE_URL);
  });

  it('el HTML escrito se muestra como texto, no se interpreta', () => {
    expect(html('<b>hola</b>')).toContain('&lt;b&gt;hola&lt;/b&gt;');
  });

  it('solo se enlazan http, https y mailto; lo demás queda como texto', () => {
    const links = (src: string) => parseInline(src).filter((n): n is Extract<Inline, { t: 'link' }> => n.t === 'link');
    for (const src of ATAQUES.filter((a) => a.startsWith('[clic]'))) for (const l of links(src)) expect(l.href).toMatch(/^(https?:\/\/|mailto:)/);
    expect(links('[ok](https://a.example)')).toHaveLength(1);
    expect(links('[correo](mailto:ana@example.com)')).toHaveLength(1);
  });

  it('las imágenes solo pueden cargar imágenes subidas a munay (sin píxeles de rastreo externos)', () => {
    const out = html('![x](https://tracker.example/pixel.gif)\n\n![y](img:abc-1)');
    const srcs = [...out.matchAll(/<img[^>]*\ssrc="([^"]*)"/g)].map((m) => m[1]);
    expect(srcs).toEqual(['/api/images/abc-1']);
  });

  it('los enlaces abren en otra pestaña sin dar acceso a munay (noopener)', () => {
    expect(html('[a](https://a.example)')).toMatch(/target="_blank" rel="noopener noreferrer"/);
  });
});

describe('Markdown: textos preparados para ser lentos (ReDoS) o muy anidados', () => {
  // El servidor admite textos de hasta 100 000 caracteres (shared/validate.ts): se prueba el peor caso.
  const N = 100_000;
  const casos: [string, string][] = [
    ['asteriscos', '*'.repeat(N)],
    ['negritas sin cerrar', '**a'.repeat(N / 3)],
    ['cursivas alternas con *', '*a '.repeat(N / 3)],
    ['cursivas alternas con _', '_a '.repeat(N / 3)],
    ['guiones bajos seguidos (antes desbordaba la pila)', '_'.repeat(N)],
    ['guiones bajos y letras', '_a'.repeat(N / 2)],
    ['corchetes (antes ≈ 11 s)', '['.repeat(N)],
    ['imágenes sin cerrar (antes ≈ 9 s)', '!['.repeat(N / 2)],
    ['enlaces sin cerrar', '[a]('.repeat(N / 4)],
    ['enlaces https sin cerrar', '[a](https://'.repeat(N / 12)],
    ['adjuntos sin cerrar', '[a](file:'.repeat(N / 9)],
    ['URL enorme', `https://${'a'.repeat(N)}.`],
    ['acentos graves', '`'.repeat(N)],
    ['citas', '> '.repeat(N / 2)],
    ['lista enorme', '- [ ] x\n'.repeat(N / 8)],
    ['negritas anidadas', `${'**'.repeat(N / 4)}x${'**'.repeat(N / 4)}`],
    ['enlaces anidados', `${'['.repeat(2000)}x${'](https://a.example)'.repeat(2000)}`],
    ['negrita y cursiva mezcladas', '**_'.repeat(N / 3)],
  ];

  it.each(casos)('%s: se procesa en menos de 1 s y sin desbordar la pila', (_, source) => {
    const start = performance.now();
    let blocks: Block[] = [];
    expect(() => {
      blocks = parseMarkdown(source);
      plainText(source);
    }).not.toThrow();
    expect(blocks.length).toBeGreaterThan(0);
    // Hoy tardan ≤ 20 ms; el margen es para máquinas lentas. Antes del arreglo, varios pasaban de 8 s.
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('el anidamiento tiene un límite: lo que pase de él se muestra como texto', () => {
    let deepest = 0;
    const walk = (nodes: Inline[], d: number) => {
      deepest = Math.max(deepest, d);
      for (const n of nodes) if ('c' in n) walk(n.c, d + 1);
    };
    walk(parseInline(`${'**'.repeat(50)}x${'**'.repeat(50)}`), 0);
    expect(deepest).toBeLessThanOrEqual(8);
  });
});

describe('Markdown: lo normal se sigue viendo igual', () => {
  it('negrita, cursiva, código, enlaces, imágenes y adjuntos', () => {
    expect(parseInline('**fuerte** *cursiva* _otra_ `código` [web](https://a.example/x?y=1) ![foto](img:a1) [acta.pdf](file:f1)').map((n) => n.t)).toEqual([
      'strong',
      'text',
      'em',
      'text',
      'em',
      'text',
      'code',
      'text',
      'link',
      'text',
      'image',
      'text',
      'file',
    ]);
  });

  it('una palabra_con_guiones no se convierte en cursiva', () => {
    expect(parseInline('variable_de_entorno y snake_case')).toEqual([{ t: 'text', v: 'variable_de_entorno y snake_case' }]);
  });
});
