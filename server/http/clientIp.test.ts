import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { clientIp } from './clientIp';

const req = (remoteAddress: string, xff?: string | string[]) =>
  ({ socket: { remoteAddress }, headers: xff === undefined ? {} : { 'x-forwarded-for': xff } }) as unknown as IncomingMessage;

describe('clientIp: dirección real detrás del proxy', () => {
  it('sin proxy de confianza, siempre la del socket (aunque llegue la cabecera)', () => {
    expect(clientIp(req('203.0.113.7', '10.0.0.1'), false)).toBe('203.0.113.7');
    expect(clientIp(req('127.0.0.1', '198.51.100.4'), false)).toBe('127.0.0.1');
  });

  it('detrás del proxy local, la que anotó el proxy', () => {
    expect(clientIp(req('127.0.0.1', '198.51.100.4'), true)).toBe('198.51.100.4');
    expect(clientIp(req('::1', '2001:db8::5'), true)).toBe('2001:db8::5');
    expect(clientIp(req('::ffff:127.0.0.1', '198.51.100.4'), true)).toBe('198.51.100.4');
  });

  it('una petición directa desde internet no puede falsificar su dirección con la cabecera', () => {
    expect(clientIp(req('203.0.113.7', '1.2.3.4'), true)).toBe('203.0.113.7');
  });

  it('usa el último valor (el del proxy), no el primero que puede inventar el cliente', () => {
    expect(clientIp(req('127.0.0.1', '1.2.3.4, 198.51.100.4'), true)).toBe('198.51.100.4');
    expect(clientIp(req('127.0.0.1', ['1.2.3.4', '198.51.100.4']), true)).toBe('198.51.100.4');
  });

  it('si la cabecera falta o trae basura, se queda con la del socket', () => {
    expect(clientIp(req('127.0.0.1'), true)).toBe('127.0.0.1');
    expect(clientIp(req('127.0.0.1', 'no-es-una-ip<script>'), true)).toBe('127.0.0.1');
    expect(clientIp(req('127.0.0.1', ' , '), true)).toBe('127.0.0.1');
  });
});
