import { describe, expect, it } from 'vitest';
import { groupKeyFrom, KEY_PATTERN, parsePath, shortId, slugify } from './routes';

describe('rutas compartidas', () => {
  it('slug sin acentos ni símbolos', () => {
    expect(slugify('HU-2 - Cajero No debería poder extornar Operaciones Aprobadas')).toBe('hu-2-cajero-no-deberia-poder-extornar-operaciones-aprobadas');
    expect(slugify('¿¡!?')).toBe('sin-titulo');
    expect(slugify('x'.repeat(100)).length).toBe(60);
  });

  it('id corto estable', () => {
    expect(shortId('89fcbd25-aea1-4a5d-8abc-e62f70e9601d')).toBe('89fcbd25aea1');
  });

  it('interpreta todas las formas de dirección', () => {
    expect(parsePath('/')).toEqual({ page: 'inbox' });
    expect(parsePath('/miembros')).toEqual({ page: 'miembros' });
    expect(parsePath('/automatizacion-qa')).toEqual({ page: 'automatizacion-qa' });
    expect(parsePath('/automatizacion-qa/pruebas-api-5C1D2E3F4A5B')).toEqual({ page: 'qa-repo', short: '5c1d2e3f4a5b' });
    expect(parsePath('/automatizacion-qa/pruebas-api-5c1d2e3f4a5b/otra')).toEqual({ page: 'desconocida' });
    expect(parsePath('/grupo/GEN/tareas')).toEqual({ page: 'grupo', key: 'GEN', tab: 'tareas' });
    expect(parsePath('/issue/web-191/titulo')).toEqual({ page: 'issue', key: 'WEB', number: 191 });
    expect(parsePath('/issue/2757baa4-3e73-43cd')).toEqual({ page: 'issue-id', id: '2757baa4-3e73-43cd' });
    expect(parsePath('/proyecto/mi-proyecto-89fcbd25aea1')).toEqual({ page: 'proyecto', short: '89fcbd25aea1' });
    expect(parsePath('/proyecto/mi-proyecto-89fcbd25aea1/issues')).toEqual({ page: 'proyecto', short: '89fcbd25aea1', tab: 'issues' });
    // Una pestaña desconocida abre la descripción en vez de fallar.
    expect(parsePath('/proyecto/mi-proyecto-89fcbd25aea1/otra')).toEqual({ page: 'proyecto', short: '89fcbd25aea1' });
    expect(parsePath('/grupo/GEN/otra')).toEqual({ page: 'desconocida' });
    expect(parsePath('/%E0%A4%A')).toEqual({ page: 'desconocida' });
  });

  it('claves de grupo cortas, válidas y sin repetir', () => {
    expect(groupKeyFrom('General', [])).toBe('GEN');
    expect(groupKeyFrom('Quality Assurance - Proyects', [])).toBe('QAP');
    expect(groupKeyFrom('DEV - Pagos', [])).toBe('DP');
    expect(groupKeyFrom('General', ['GEN'])).toBe('GEN2');
    expect(groupKeyFrom('Ñandú', [])).toBe('NAN');
    for (const name of ['General', 'A', '123 abc', '---', 'Quality Assurance - Proyects']) expect(groupKeyFrom(name, ['GEN'])).toMatch(KEY_PATTERN);
  });
});
