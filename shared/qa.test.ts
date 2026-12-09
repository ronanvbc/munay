import { describe, expect, it } from 'vitest';
import { canManageQaRepo, checkQaRepoInput, QA_LIMITS, qaBranchOk, qaCloneCommand, qaUrlOk } from './qa';

const valid = { name: 'Pruebas de la API', url: 'https://github.com/equipo/pruebas-api.git', branch: 'main', framework: 'karate', instructions: '' };

describe('qaUrlOk', () => {
  it('acepta https, http con ruta, ssh y la forma corta git@', () => {
    for (const url of [
      'https://github.com/equipo/pruebas-api.git',
      'https://github.com/equipo/pruebas-api',
      'http://gitlab.interno:8080/qa/karate',
      'https://dev.azure.com/org/proyecto/_git/pruebas',
      'ssh://git@servidor:2222/equipo/pruebas.git',
      'git@github.com:equipo/pruebas.git',
    ])
      expect(qaUrlOk(url), url).toBe(true);
  });

  it('rechaza direcciones con credenciales: Munay no guarda secretos', () => {
    expect(qaUrlOk('https://ghp_token123@github.com/equipo/pruebas.git')).toBe(false);
    expect(qaUrlOk('https://usuario:clave@github.com/equipo/pruebas.git')).toBe(false);
  });

  it('rechaza lo que una consola interpretaría o no es un repositorio', () => {
    for (const url of [
      '',
      'github.com/equipo/pruebas',
      'https://github.com',
      'https://github.com/',
      'javascript:alert(1)',
      'file:///C:/repos/pruebas',
      'https://github.com/equipo/pruebas; rm -rf ~',
      'https://github.com/equipo/pruebas && calc',
      'https://github.com/equipo/$(whoami)',
      'https://github.com/equipo/pruebas?token=x',
      'https://github.com/equipo/"pruebas"',
      `https://github.com/${'a'.repeat(QA_LIMITS.url)}`,
    ])
      expect(qaUrlOk(url), url).toBe(false);
  });
});

describe('qaBranchOk', () => {
  it('acepta nombres de rama habituales', () => {
    for (const b of ['main', 'develop', 'feature/login-2', 'release-1.4', 'v2.0_qa']) expect(qaBranchOk(b), b).toBe(true);
  });

  it('rechaza lo que git no admite o una consola interpretaría', () => {
    for (const b of ['', '-x', '--upload-pack=evil', 'a..b', 'a//b', '/main', 'main/', 'main.', 'main.lock', 'rama con espacio', 'main;ls', 'a$b'])
      expect(qaBranchOk(b), b).toBe(false);
  });
});

describe('checkQaRepoInput', () => {
  it('devuelve los datos limpios', () => {
    expect(checkQaRepoInput({ ...valid, name: '  Pruebas de la API  ', instructions: '  Copia local.properties.example  ' })).toEqual({
      ok: true,
      value: { ...valid, instructions: 'Copia local.properties.example' },
    });
    expect(checkQaRepoInput({ ...valid, instructions: undefined })).toEqual({ ok: true, value: valid });
  });

  it('señala el primer campo con problema', () => {
    expect(checkQaRepoInput({ ...valid, name: '   ' })).toEqual({ ok: false, problem: 'name' });
    expect(checkQaRepoInput({ ...valid, url: 'no-es-url' })).toEqual({ ok: false, problem: 'url' });
    expect(checkQaRepoInput({ ...valid, branch: '--x' })).toEqual({ ok: false, problem: 'branch' });
    expect(checkQaRepoInput({ ...valid, framework: 'cypress' })).toEqual({ ok: false, problem: 'framework' });
    expect(checkQaRepoInput({ ...valid, instructions: 'x'.repeat(QA_LIMITS.instructions + 1) })).toEqual({ ok: false, problem: 'instructions' });
    expect(checkQaRepoInput(null)).toEqual({ ok: false, problem: 'name' });
  });

  it('Playwright está «En construcción»: todavía no se acepta', () => {
    expect(checkQaRepoInput({ ...valid, framework: 'playwright' })).toEqual({ ok: false, problem: 'frameworkNotReady' });
  });
});

describe('qaCloneCommand y permisos', () => {
  it('arma el comando con la rama elegida', () => {
    expect(qaCloneCommand({ url: 'git@github.com:equipo/pruebas.git', branch: 'develop' })).toBe(
      'git clone --branch develop git@github.com:equipo/pruebas.git',
    );
  });

  it('editar o quitar: quien lo registró o un administrador', () => {
    expect(canManageQaRepo({ createdBy: 'ana' }, { id: 'ana', isAdmin: false })).toBe(true);
    expect(canManageQaRepo({ createdBy: 'ana' }, { id: 'beto', isAdmin: false })).toBe(false);
    expect(canManageQaRepo({ createdBy: 'ana' }, { id: 'root', isAdmin: true })).toBe(true);
    expect(canManageQaRepo({ createdBy: null }, { id: 'beto', isAdmin: false })).toBe(false);
  });
});
