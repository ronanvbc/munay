import { describe, expect, it } from 'vitest';
import type { QaFeature } from '../../../shared/qaAgent';
import { buildCatalogTree, catalogTags, filterCatalog } from './catalogTree';

const feature = (path: string, name: string, scenarios: [string, string[]][] = [['Escenario', []]], tags: string[] = []): QaFeature => ({
  path,
  name,
  tags,
  scenarios: scenarios.map(([n, t], i) => ({ name: n, line: i + 2, tags: t, outline: false })),
});

const features = [
  feature('src/test/java/pagos/alta/alta.feature', 'Alta de pagos', [
    ['Pago simple', ['@smoke']],
    ['Pago masivo', ['@lento']],
  ]),
  feature('src/test/java/pagos/baja.feature', 'Baja de pagos', [['Anular', []]], ['@pagos']),
  feature('src/test/java/clientes/registro/natural/natural.feature', 'Registro natural'),
  feature('otros/suelto.feature', 'Fuera de la raíz'),
];

describe('árbol del catálogo', () => {
  const tree = buildCatalogTree({ featuresRoot: 'src/test/java', labels: { 'src/test/java/pagos': 'Pagos y cobros' } }, features);

  it('parte de featuresRoot, cuenta features y escenarios, y lo de fuera cuelga con su ruta', () => {
    expect([tree.featureCount, tree.scenarioCount]).toEqual([4, 5]);
    expect(tree.folders.map((f) => [f.name, f.label, f.featureCount, f.scenarioCount])).toEqual([
      ['clientes / registro / natural', null, 1, 1],
      ['otros', null, 1, 1],
      ['pagos', 'Pagos y cobros', 2, 3],
    ]);
    const pagos = tree.folders[2];
    expect(pagos.features.map((f) => f.name)).toEqual(['Baja de pagos']);
    expect(pagos.folders.map((f) => f.name)).toEqual(['alta']);
  });

  it('sin featuresRoot el árbol empieza en la raíz del repositorio', () => {
    const t = buildCatalogTree({ featuresRoot: '', labels: {} }, [feature('a.feature', 'A'), feature('x/b.feature', 'B')]);
    expect([t.features.map((f) => f.name), t.folders.map((f) => f.name)]).toEqual([['A'], ['x']]);
  });
});

describe('búsqueda y tags', () => {
  it('lista los tags por uso', () => {
    expect(catalogTags(features)).toEqual([
      { tag: '@lento', count: 1 },
      { tag: '@pagos', count: 1 },
      { tag: '@smoke', count: 1 },
    ]);
  });

  it('el texto busca en feature, ruta y escenarios, sin acentos ni mayúsculas', () => {
    expect(filterCatalog(features, 'MASIVO', []).map((f) => [f.name, f.scenarios.map((s) => s.name)])).toEqual([['Alta de pagos', ['Pago masivo']]]);
    expect(filterCatalog(features, 'registro', []).map((f) => f.name)).toEqual(['Registro natural']);
    expect(filterCatalog(features, 'pagos', []).map((f) => f.scenarios.length)).toEqual([2, 1]);
  });

  it('un tag de la feature vale para todos sus escenarios; varios tags se combinan con «o»', () => {
    expect(filterCatalog(features, '', ['@pagos']).map((f) => f.name)).toEqual(['Baja de pagos']);
    expect(filterCatalog(features, '', ['@smoke', '@pagos']).map((f) => [f.name, f.scenarios.map((s) => s.name)])).toEqual([
      ['Alta de pagos', ['Pago simple']],
      ['Baja de pagos', ['Anular']],
    ]);
    expect(filterCatalog(features, '', [])).toBe(features);
  });
});
