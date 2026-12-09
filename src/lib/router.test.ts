import { describe, expect, it } from 'vitest';
import { parsePath } from '../../shared/routes';
import { href, legacyHashPath, resolveRoute, setLinkData, type LinkData, type Route } from './router';

const data = {
  groups: [
    {
      id: 'g-uuid-1',
      key: 'GEN',
      name: 'General',
      workspace: {
        projects: [
          {
            id: '89fcbd25-aea1-4a5d-8abc-e62f70e9601d',
            name: 'WEB - [Portal] - Mejoras de pagos',
            issues: [{ id: 'i-uuid-7', title: 'Cajero no debería poder extornar', number: 12 }],
          },
        ],
      },
    },
  ],
  views: [{ id: '0f9e8d7c-6b5a-4321-8765-0123456789ab', name: 'Urgentes' }],
  qaRepos: [{ id: '5c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d4e5', name: 'Pruebas de la API (Karate)' }],
} as unknown as LinkData;

const resolve = (path: string) => resolveRoute(parsePath(path), path, data);

describe('direcciones legibles', () => {
  setLinkData(data);

  it('genera direcciones cortas y con nombre', () => {
    expect(href({ page: 'grupo', groupId: 'g-uuid-1' })).toBe('/grupo/GEN');
    expect(href({ page: 'grupo-tareas', groupId: 'g-uuid-1' })).toBe('/grupo/GEN/tareas');
    expect(href({ page: 'proyecto', groupId: 'g-uuid-1', projectId: '89fcbd25-aea1-4a5d-8abc-e62f70e9601d' })).toBe(
      '/proyecto/web-portal-mejoras-de-pagos-89fcbd25aea1',
    );
    expect(href({ page: 'proyecto', groupId: 'g-uuid-1', projectId: '89fcbd25-aea1-4a5d-8abc-e62f70e9601d', tab: 'issues' })).toBe(
      '/proyecto/web-portal-mejoras-de-pagos-89fcbd25aea1/issues',
    );
    expect(href({ page: 'issue', groupId: 'g-uuid-1', projectId: 'x', issueId: 'i-uuid-7' })).toBe('/issue/GEN-12/cajero-no-deberia-poder-extornar');
    expect(href({ page: 'vista', viewId: '0f9e8d7c-6b5a-4321-8765-0123456789ab' })).toBe('/vista/urgentes-0f9e8d7c6b5a');
  });

  it('cada dirección vuelve a su página', () => {
    const routes: Route[] = [
      { page: 'inbox' },
      { page: 'mis-tareas' },
      { page: 'proyectos' },
      { page: 'agente' },
      { page: 'vistas' },
      { page: 'miembros' },
      { page: 'admin' },
      { page: 'grupo', groupId: 'g-uuid-1' },
      { page: 'grupo-tareas', groupId: 'g-uuid-1' },
      { page: 'proyecto', groupId: 'g-uuid-1', projectId: '89fcbd25-aea1-4a5d-8abc-e62f70e9601d' },
      { page: 'proyecto', groupId: 'g-uuid-1', projectId: '89fcbd25-aea1-4a5d-8abc-e62f70e9601d', tab: 'issues' },
      { page: 'issue', groupId: 'g-uuid-1', projectId: '89fcbd25-aea1-4a5d-8abc-e62f70e9601d', issueId: 'i-uuid-7' },
      { page: 'vista', viewId: '0f9e8d7c-6b5a-4321-8765-0123456789ab' },
    ];
    for (const r of routes) expect(resolve(href(r))).toEqual(r);
  });

  it('el título en la dirección es decorativo y la clave no distingue mayúsculas', () => {
    expect(resolve('/issue/gen-12/otro-titulo')).toMatchObject({ page: 'issue', issueId: 'i-uuid-7' });
    expect(resolve('/proyecto/cualquier-cosa-89fcbd25aea1')).toMatchObject({ page: 'proyecto' });
    expect(resolve('/grupo/gen')).toMatchObject({ page: 'grupo', groupId: 'g-uuid-1' });
  });

  it('lo que no puedes ver lleva a «sin acceso», sin distinguir si existe', () => {
    expect(resolve('/grupo/QA')).toEqual({ page: 'sin-acceso', path: '/grupo/QA', what: 'grupo' });
    expect(resolve('/issue/GEN-999/x')).toMatchObject({ page: 'sin-acceso', what: 'issue' });
    expect(resolve('/proyecto/otro-aaaaaaaaaaaa')).toMatchObject({ page: 'sin-acceso', what: 'proyecto' });
    expect(resolve('/no/existe')).toMatchObject({ page: 'sin-acceso', what: 'pagina' });
  });

  it('los enlaces antiguos con # siguen funcionando', () => {
    const old = '#/grupo/g-uuid-1/proyecto/89fcbd25-aea1-4a5d-8abc-e62f70e9601d/issue/i-uuid-7';
    expect(resolve(legacyHashPath(old)!)).toMatchObject({ page: 'issue', issueId: 'i-uuid-7' });
    expect(resolve(legacyHashPath('#/grupo/g-uuid-1/proyecto/89fcbd25-aea1-4a5d-8abc-e62f70e9601d')!)).toMatchObject({ page: 'proyecto' });
    expect(resolve(legacyHashPath('#/grupo/g-uuid-1')!)).toMatchObject({ page: 'grupo' });
    expect(legacyHashPath('')).toBeNull();
  });

  it('Automatización QA: la sección y cada repositorio por su nombre', () => {
    expect(href({ page: 'automatizacion-qa' })).toBe('/automatizacion-qa');
    expect(href({ page: 'qa-repo', repoId: '5c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d4e5' })).toBe('/automatizacion-qa/pruebas-de-la-api-karate-5c1d2e3f4a5b');
    expect(resolve('/automatizacion-qa')).toEqual({ page: 'automatizacion-qa' });
    expect(resolve('/automatizacion-qa/otro-nombre-5c1d2e3f4a5b')).toEqual({ page: 'qa-repo', repoId: '5c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d4e5' });
    // Un repositorio que no existe o de un grupo que no ves: no se revela nada.
    expect(resolve('/automatizacion-qa/secreto-aaaaaaaaaaaa')).toEqual({ page: 'sin-acceso', path: '/automatizacion-qa/secreto-aaaaaaaaaaaa', what: 'pagina' });
  });
});
