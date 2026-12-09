import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SecretBox } from './secrets';

const newKey = () => randomBytes(32).toString('base64');

describe('cifrado de secretos', () => {
  it('lo cifrado se descifra con la misma llave y el mismo propósito', () => {
    const box = SecretBox.fromBase64(newKey());
    const sealed = box.seal('sk-prueba-1234', 'agent.apiKey');
    expect(sealed).toMatch(/^v1\./);
    expect(sealed).not.toContain('sk-prueba');
    expect(box.open(sealed, 'agent.apiKey')).toBe('sk-prueba-1234');
  });

  it('cifrar dos veces lo mismo da resultados distintos (no revela si dos claves son iguales)', () => {
    const box = SecretBox.fromBase64(newKey());
    expect(box.seal('igual', 'p')).not.toBe(box.seal('igual', 'p'));
  });

  it('otra llave, otro propósito o un valor alterado no se descifran', () => {
    const box = SecretBox.fromBase64(newKey());
    const sealed = box.seal('sk-prueba', 'agent.apiKey');
    expect(() => SecretBox.fromBase64(newKey()).open(sealed, 'agent.apiKey')).toThrow();
    expect(() => box.open(sealed, 'otro.campo')).toThrow();
    const [v, iv, tag, data] = sealed.split('.');
    const flipped = Buffer.from(data, 'base64');
    flipped[0] ^= 1;
    expect(() => box.open([v, iv, tag, flipped.toString('base64')].join('.'), 'agent.apiKey')).toThrow();
    expect(() => box.open('v0.a.b.c', 'agent.apiKey')).toThrow(/formato/);
  });

  it('solo acepta llaves de 32 bytes en base64', () => {
    expect(() => SecretBox.fromBase64('corta')).toThrow(/32 bytes/);
    expect(() => SecretBox.fromBase64(randomBytes(16).toString('base64'))).toThrow(/32 bytes/);
    expect(() => SecretBox.fromBase64(randomBytes(32).toString('hex'))).toThrow(/32 bytes/);
    expect(() => SecretBox.fromBase64(` ${newKey()}\n`)).not.toThrow();
  });
});
