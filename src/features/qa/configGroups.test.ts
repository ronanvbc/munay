import { describe, expect, it } from 'vitest';
import type { QaConfigKey } from '../../../shared/qaAgent';
import { groupConfig, splitEnv } from './configGroups';

const key = (k: string, over: Partial<QaConfigKey> = {}): QaConfigKey => ({
  key: k,
  description: '',
  optional: false,
  secret: false,
  set: false,
  placeholder: false,
  value: null,
  inTemplate: true,
  ...over,
});

describe('configuración agrupada', () => {
  const envs = ['dev', 'qa'];

  it('separa el prefijo de ambiente solo si es un ambiente del proyecto y el resto también es una clave', () => {
    const known = new Set(['db.url']);
    expect(splitEnv('qa.db.url', envs, known)).toEqual({ env: 'qa', base: 'db.url' });
    expect(splitEnv('ventas.db.url', envs, known)).toEqual({ env: null, base: 'ventas.db.url' });
    // Una app que se llama igual que un ambiente: «dev.tipo.doc» no es «tipo.doc en dev».
    expect(splitEnv('dev.tipo.doc', envs, known)).toEqual({ env: null, base: 'dev.tipo.doc' });
    // La clave base no existe, pero su sección sí (`db.`): es una variante por ambiente.
    expect(splitEnv('dev.db.password', envs, known)).toEqual({ env: 'dev', base: 'db.password' });
  });

  it('secciones por primer tramo, variantes por ambiente y estado de cada clave', () => {
    const sections = groupConfig(
      [
        key('ventas.user', { set: true, placeholder: true, value: 'tu_usuario' }),
        key('ventas.password'),
        key('qa.ventas.password', { set: true, secret: true, inTemplate: false, optional: true }),
        key('ventas.extra', { optional: true }),
        key('API_URL', { set: true, value: 'http://x' }),
      ],
      envs,
    );
    expect(sections.map((s) => [s.name, s.required, s.done])).toEqual([
      ['ventas', 2, 1],
      ['API', 1, 1],
    ]);
    const ventas = sections[0].rows;
    expect(ventas.map((r) => [r.base, r.status, r.overrides.map((o) => o.env)])).toEqual([
      ['ventas.user', 'placeholder', []],
      // La contraseña solo está puesta para qa: cuenta como completa.
      ['ventas.password', 'ok', ['qa']],
      ['ventas.extra', 'optional', []],
    ]);
  });
});
