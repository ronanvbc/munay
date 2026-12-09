import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Reglas de dependencias entre carpetas. Si alguien cruza una frontera (el front importando
 * código del servidor, la capa HTTP conociendo el negocio…), esta prueba falla y dice dónde.
 *
 *   src/     → shared/                      (nunca server/, node:*, mssql)
 *   shared/  → nada propio                  (ni src/, ni server/, ni Node, ni navegador, ni React)
 *   server/  → shared/                      (nunca src/)
 *     http/     no conoce modules/ (el negocio)
 *     data/     no conoce http/ ni modules/
 *     modules/  un módulo no importa las rutas de otro; solo app.ts las une
 *
 * Dentro del front (src/), las dependencias van en un solo sentido:
 *   app/  →  features/<área>/  →  components/  →  lib/  →  shared/
 *   - lib/ y components/ no conocen ninguna área ni app/; lib/ tampoco conoce components/.
 *   - Un área solo usa otra si está declarada en FEATURE_DEPS (y esa tabla no tiene ciclos).
 *   - Ningún archivo del front forma un ciclo de imports.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function filesIn(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return filesIn(path);
    return /\.tsx?$/.test(e.name) ? [path] : [];
  });
}

interface Import {
  file: string;
  /** Tal como está escrito (`node:fs`, `react`) o, si es relativo, la ruta resuelta desde la raíz. */
  target: string;
}

function importsOf(file: string): Import[] {
  const text = readFileSync(join(ROOT, file), 'utf8');
  const specs = [...text.matchAll(/(?:^|\n)\s*(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1] ?? m[2]);
  return specs.map((spec) => ({
    file: file.split(sep).join('/'),
    target: spec.startsWith('.')
      ? relative(ROOT, resolve(ROOT, dirname(file), spec))
          .split(sep)
          .join('/')
      : spec,
  }));
}

const isTest = (f: string) => /\.test\.tsx?$/.test(f);
const all = (dir: string, withTests = false) =>
  filesIn(dir)
    .filter((f) => withTests || !isTest(f))
    .flatMap(importsOf);
const show = (list: Import[]) => list.map((i) => `${i.file} → ${i.target}`);

describe('arquitectura: dependencias entre carpetas', () => {
  it('el front no importa código del servidor ni módulos de Node', () => {
    const bad = all('src').filter((i) => i.target.startsWith('server/') || i.target.startsWith('node:') || i.target === 'mssql');
    expect(show(bad)).toEqual([]);
  });

  it('shared/ no depende de nada propio de un lado', () => {
    const bad = all('shared').filter(
      (i) =>
        i.target.startsWith('src/') || i.target.startsWith('server/') || i.target.startsWith('node:') || ['mssql', 'react', 'react-dom'].includes(i.target),
    );
    expect(show(bad)).toEqual([]);
  });

  it('el servidor no importa código del front', () => {
    expect(show(all('server', true).filter((i) => i.target.startsWith('src/')))).toEqual([]);
  });

  it('la capa HTTP no conoce el negocio y el acceso a datos no conoce HTTP ni los módulos', () => {
    const http = all('server/http').filter((i) => i.target.startsWith('server/modules/'));
    const data = all('server/data').filter((i) => i.target.startsWith('server/http/') || i.target.startsWith('server/modules/'));
    expect(show([...http, ...data])).toEqual([]);
  });

  it('el agente local (qa-agent/) solo usa shared/ y Node; nadie importa el agente', () => {
    const inside = all('qa-agent', true).filter((i) => i.target.startsWith('src/') || i.target.startsWith('server/') || i.target === 'mssql');
    const outside = [...all('src', true), ...all('server', true), ...all('shared', true)].filter((i) => i.target.startsWith('qa-agent/'));
    expect(show([...inside, ...outside])).toEqual([]);
  });

  it('solo app.ts une las rutas de los módulos', () => {
    const bad = all('server', true).filter((i) => /^server\/modules\/[^/]+\/routes$/.test(i.target) && i.file !== 'server/app.ts');
    expect(show(bad)).toEqual([]);
  });

  it('la prueba ve los imports (no pasa en vacío)', () => {
    expect(all('src').some((i) => i.target.startsWith('shared/'))).toBe(true);
    expect(all('server').some((i) => i.target === 'server/modules/groups/routes')).toBe(true);
    expect(all('src/features').some((i) => i.target.startsWith('src/features/'))).toBe(true);
  });
});

/**
 * Qué área del front puede usar a cuál. Añadir una flecha aquí es una decisión de diseño:
 * si dos áreas acaban necesitándose mutuamente, lo compartido baja a components/ o lib/.
 */
const FEATURE_DEPS: Record<string, string[]> = {
  access: [],
  admin: [],
  agent: [],
  auth: [],
  comments: [],
  inbox: [],
  members: [],
  qa: [],
  templates: [],
  issues: ['comments', 'templates'],
  projects: ['issues', 'comments', 'templates'],
  views: ['projects'],
  groups: ['projects', 'issues', 'templates'],
};

const featureOf = (path: string) => /^src\/features\/([^/]+)\//.exec(path)?.[1];

function findCycle(graph: Map<string, Iterable<string>>): string[] | null {
  const state = new Map<string, 'abierto' | 'cerrado'>();
  const stack: string[] = [];
  const visit = (node: string): string[] | null => {
    state.set(node, 'abierto');
    stack.push(node);
    for (const next of graph.get(node) ?? []) {
      if (state.get(next) === 'abierto') return [...stack.slice(stack.indexOf(next)), next];
      if (!state.has(next)) {
        const found = visit(next);
        if (found) return found;
      }
    }
    stack.pop();
    state.set(node, 'cerrado');
    return null;
  };
  for (const node of graph.keys()) {
    if (state.has(node)) continue;
    const found = visit(node);
    if (found) return found;
  }
  return null;
}

describe('arquitectura del front: app → features → components → lib', () => {
  const front = all('src');
  const extensionless = (p: string) => p.replace(/\.tsx?$/, '');

  it('lib/ y components/ no conocen ninguna área ni app/; lib/ no conoce components/', () => {
    const bad = front.filter(
      (i) =>
        (/^src\/(lib|components)\//.test(i.file) && /^src\/(features|app)\//.test(i.target)) ||
        (i.file.startsWith('src/lib/') && i.target.startsWith('src/components/')),
    );
    expect(show(bad)).toEqual([]);
  });

  it('las áreas no importan app/', () => {
    expect(show(front.filter((i) => i.file.startsWith('src/features/') && i.target.startsWith('src/app/')))).toEqual([]);
  });

  it('un área solo usa las áreas declaradas en FEATURE_DEPS', () => {
    const existing = readdirSync(join(ROOT, 'src/features')).sort();
    expect(Object.keys(FEATURE_DEPS).sort()).toEqual(existing);
    const bad = front.filter((i) => {
      const from = featureOf(i.file);
      const to = featureOf(i.target);
      return from && to && from !== to && !FEATURE_DEPS[from].includes(to);
    });
    expect(show(bad)).toEqual([]);
  });

  it('FEATURE_DEPS no tiene ciclos', () => {
    expect(findCycle(new Map(Object.entries(FEATURE_DEPS)))).toBeNull();
  });

  it('ningún archivo del front forma un ciclo de imports', () => {
    const graph = new Map<string, string[]>();
    for (const i of front) {
      if (!i.target.startsWith('src/')) continue;
      const from = extensionless(i.file);
      graph.set(from, [...(graph.get(from) ?? []), i.target]);
    }
    expect(findCycle(graph)).toBeNull();
  });
});
