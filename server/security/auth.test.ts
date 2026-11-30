import { describe, expect, it } from 'vitest';
import { hashPassword, LoginLimiter, sniffImage, timingDummyHash, verifyPassword } from './auth';

const bytes = (...xs: (number | string)[]) => new Uint8Array(xs.flatMap((x) => (typeof x === 'string' ? [...x].map((c) => c.charCodeAt(0)) : [x])));

describe('sniffImage', () => {
  it('reconoce los formatos admitidos por su firma', () => {
    expect(sniffImage(bytes(0x89, 'PNG', 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniffImage(bytes('GIF89a'))).toBe('image/gif');
    expect(sniffImage(bytes('RIFF', 0, 0, 0, 0, 'WEBP'))).toBe('image/webp');
    expect(sniffImage(bytes(0, 0, 0, 0x1c, 'ftyp', 'avif'))).toBe('image/avif');
    expect(sniffImage(bytes('BM', 0, 0))).toBe('image/bmp');
  });

  it('rechaza lo que no es imagen aunque se declare como tal', () => {
    expect(sniffImage(bytes('<svg onload=alert(1)>'))).toBeNull();
    expect(sniffImage(bytes('<html>'))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
});

describe('LoginLimiter', () => {
  it('bloquea una cuenta tras 5 fallos y lo indica una sola vez', () => {
    const l = new LoginLimiter();
    const locks = Array.from({ length: 5 }, () => l.fail('ana|1.1.1.1', 0, '1.1.1.1'));
    expect(locks).toEqual([false, false, false, false, true]);
    expect(l.blockedFor('ana|1.1.1.1', 1000, '1.1.1.1')).toBeGreaterThan(0);
    expect(l.blockedFor('ana|1.1.1.1', 61_000, '1.1.1.1')).toBe(0);
  });

  it('bloquea una dirección que prueba muchos usuarios distintos', () => {
    const l = new LoginLimiter({ perAddress: 10 });
    for (let i = 0; i < 9; i++) l.fail(`user${i}|9.9.9.9`, 0, '9.9.9.9');
    expect(l.blockedFor('nuevo|9.9.9.9', 0, '9.9.9.9')).toBe(0);
    expect(l.fail('user9|9.9.9.9', 0, '9.9.9.9')).toBe(true);
    // Un usuario nunca probado también queda frenado desde esa dirección…
    expect(l.blockedFor('otro|9.9.9.9', 1000, '9.9.9.9')).toBeGreaterThan(0);
    // …pero no desde otra.
    expect(l.blockedFor('otro|8.8.8.8', 1000, '8.8.8.8')).toBe(0);
  });

  it('la ventana por dirección se reinicia si los fallos están separados', () => {
    const l = new LoginLimiter({ perAddress: 3, addressWindowMs: 1000 });
    l.fail('a|x', 0, 'x');
    l.fail('b|x', 500, 'x');
    expect(l.fail('c|x', 5000, 'x')).toBe(false);
  });

  it('mantiene la memoria acotada', () => {
    const l = new LoginLimiter({ maxEntries: 50, accountLockMs: 10, addressWindowMs: 10 });
    for (let i = 0; i < 200; i++) l.fail(`u${i}|ip${i}`, i * 100, `ip${i}`);
    expect(l.size).toBeLessThanOrEqual(60);
  });
});

describe('contraseñas', () => {
  it('el hash señuelo es válido pero no coincide con nada habitual', async () => {
    const dummy = await timingDummyHash();
    expect(dummy.startsWith('scrypt$')).toBe(true);
    expect(await timingDummyHash()).toBe(dummy);
    expect(await verifyPassword('secreto123', dummy)).toBe(false);
  });

  it('verifica el hash propio', async () => {
    const h = await hashPassword('secreto123');
    expect(await verifyPassword('secreto123', h)).toBe(true);
    expect(await verifyPassword('otra', h)).toBe(false);
  });
});
