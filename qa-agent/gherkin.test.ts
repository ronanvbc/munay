import { describe, expect, it } from 'vitest';
import { parseFeature } from './gherkin';
import { readManifest } from './manifest';

describe('parseFeature (lectura de archivos .feature)', () => {
  it('lee la Feature, sus tags y cada escenario con su línea y sus tags', () => {
    const text = [
      '@api @regresion',
      'Feature: Registro de clientes',
      '',
      '  Background:',
      '    * url baseUrl',
      '',
      '  @smoke',
      '  Scenario: Alta de cliente natural',
      '    Given path "clientes"',
      '',
      '  @datos @smoke # comentario tras los tags',
      '  Scenario Outline: Alta con <tipo>',
      '    * print tipo',
      '    @soloqa',
      '    Examples:',
      '      | tipo |',
      '      | A    |',
      '  Scenario: Sin tags',
    ].join('\n');
    expect(parseFeature(text)).toEqual({
      name: 'Registro de clientes',
      tags: ['@api', '@regresion'],
      scenarios: [
        { name: 'Alta de cliente natural', line: 8, tags: ['@smoke'], outline: false },
        { name: 'Alta con <tipo>', line: 12, tags: ['@datos', '@smoke'], outline: true },
        { name: 'Sin tags', line: 18, tags: [], outline: false },
      ],
    });
  });

  it('ignora lo que hay dentro de bloques """ (JSON de Karate que menciona «Scenario:»)', () => {
    const text = ['Feature: F', 'Scenario: Real', '  * def x =', '  """', '  Scenario: falso', '  @falso', '  """', '@ok', 'Scenario: Otro'].join('\r\n');
    const parsed = parseFeature(text);
    expect(parsed.scenarios.map((s) => [s.name, s.tags])).toEqual([
      ['Real', []],
      ['Otro', ['@ok']],
    ]);
  });

  it('tolera BOM, archivos vacíos y Feature sin nombre', () => {
    expect(parseFeature('\uFEFFFeature:\nScenario: A')).toEqual({ name: '', tags: [], scenarios: [{ name: 'A', line: 2, tags: [], outline: false }] });
    expect(parseFeature('')).toEqual({ name: '', tags: [], scenarios: [] });
  });
});

describe('munay-qa.json', () => {
  it('acepta las claves conocidas y limpia las rutas', () => {
    expect(
      readManifest(
        JSON.stringify({
          featuresRoot: 'src/test/java/',
          envs: ['dev', 'qa', 'qa'],
          defaultEnv: 'qa',
          exclude: ['legacy'],
          labels: { 'src/test/java/pagos/': ' Pagos ' },
        }),
      ),
    ).toEqual({
      ok: true,
      value: { featuresRoot: 'src/test/java', envs: ['dev', 'qa'], defaultEnv: 'qa', exclude: ['legacy'], labels: { 'src/test/java/pagos': 'Pagos' } },
    });
    expect(readManifest('{}')).toEqual({ ok: true, value: {} });
    expect(readManifest(JSON.stringify({ envsByFolder: { 'src/test/java/pagos/': ['qa', 'qa', 'dev'] } }))).toEqual({
      ok: true,
      value: { envsByFolder: { 'src/test/java/pagos': ['qa', 'dev'] } },
    });
  });

  it('un archivo mal escrito se ignora entero: JSON roto, claves desconocidas o rutas que salen del repositorio', () => {
    for (const raw of [
      '{ roto',
      '[]',
      JSON.stringify({ envs: 'qa' }),
      JSON.stringify({ envs: ['qa; rm -rf /'] }),
      JSON.stringify({ featuresRoot: '../otro' }),
      JSON.stringify({ featuresRoot: 'C:/Windows' }),
      JSON.stringify({ exclude: ['/etc'] }),
      JSON.stringify({ desconocida: true }),
      JSON.stringify({ labels: { '../x': 'y' } }),
      JSON.stringify({ envsByFolder: { a: 'qa' } }),
      JSON.stringify({ envsByFolder: { '../a': ['qa'] } }),
    ])
      expect(readManifest(raw), raw).toEqual({ ok: false });
    expect(readManifest(null)).toEqual({ ok: false });
  });
});
