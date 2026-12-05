import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { ErrorCode } from '../../shared/errors';

const KEY_LENGTH = 64;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password, salt, KEY_LENGTH, { N: 16384, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key))));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const key = await derive(password, Buffer.from(salt, 'base64'));
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** Qué le falta a una contraseña: el código para la web y el texto para la terminal y la API. */
export interface PasswordProblem {
  code: Extract<ErrorCode, `password.${string}`>;
  message: string;
}

export function passwordProblem(password: unknown): PasswordProblem | null {
  if (typeof password !== 'string' || password.length < 8) return { code: 'password.tooShort', message: 'La contraseña debe tener al menos 8 caracteres.' };
  if (password.length > 200) return { code: 'password.tooLong', message: 'La contraseña es demasiado larga.' };
  return null;
}

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Hash válido de una contraseña que nadie conoce. Al iniciar sesión con un usuario inexistente se
 * verifica contra él, así la respuesta tarda lo mismo y no revela qué usuarios existen.
 */
let dummyHash: Promise<string> | null = null;
export const timingDummyHash = () => (dummyHash ??= hashPassword(randomBytes(24).toString('base64')));

interface Bucket {
  fails: number;
  until: number;
  last: number;
}

export interface LimiterOptions {
  /** Fallos seguidos por usuario+dirección antes de bloquear. */
  perAccount?: number;
  accountLockMs?: number;
  /** Fallos desde una misma dirección, para cualquier usuario, dentro de la ventana. */
  perAddress?: number;
  addressWindowMs?: number;
  /** Entradas máximas en memoria antes de purgar las antiguas. */
  maxEntries?: number;
}

/**
 * Dos límites a la vez:
 * - usuario+dirección: 5 fallos → 1 minuto (frena adivinar la contraseña de una cuenta);
 * - dirección sola: 30 fallos en 15 minutos → bloqueo de esa dirección (frena probar una misma
 *   contraseña contra muchos usuarios, que el primer límite no detecta).
 * La memoria está acotada: las entradas viejas se purgan solas.
 */
export class LoginLimiter {
  private accounts = new Map<string, Bucket>();
  private addresses = new Map<string, Bucket>();
  private readonly o: Required<LimiterOptions>;

  constructor(options: LimiterOptions = {}) {
    this.o = {
      perAccount: options.perAccount ?? 5,
      accountLockMs: options.accountLockMs ?? 60_000,
      perAddress: options.perAddress ?? 30,
      addressWindowMs: options.addressWindowMs ?? 15 * 60_000,
      maxEntries: options.maxEntries ?? 10_000,
    };
  }

  private static wait(b: Bucket | undefined, now: number) {
    return b && b.until > now ? Math.ceil((b.until - now) / 1000) : 0;
  }

  /** Seconds to wait, or 0. `address` is optional so older callers keep working. */
  blockedFor(key: string, now: number, address?: string): number {
    return Math.max(LoginLimiter.wait(this.accounts.get(key), now), address ? LoginLimiter.wait(this.addresses.get(address), now) : 0);
  }

  /** Returns true when this failure triggered a new lock (worth auditing). */
  fail(key: string, now: number, address?: string): boolean {
    let locked = false;
    const a = this.accounts.get(key) ?? { fails: 0, until: 0, last: now };
    a.fails += 1;
    a.last = now;
    if (a.fails >= this.o.perAccount) {
      a.fails = 0;
      a.until = now + this.o.accountLockMs;
      locked = true;
    }
    this.accounts.set(key, a);

    if (address) {
      const b = this.addresses.get(address);
      const bucket = b && now - b.last <= this.o.addressWindowMs ? b : { fails: 0, until: 0, last: now };
      bucket.fails += 1;
      bucket.last = now;
      if (bucket.fails >= this.o.perAddress) {
        bucket.fails = 0;
        bucket.until = now + this.o.addressWindowMs;
        locked = true;
      }
      this.addresses.set(address, bucket);
    }
    this.prune(now);
    return locked;
  }

  succeed = (key: string) => this.accounts.delete(key);

  get size() {
    return this.accounts.size + this.addresses.size;
  }

  /** Drops buckets that are neither locked nor recent. */
  prune(now: number, force = false) {
    if (!force && this.size <= this.o.maxEntries) return;
    const horizon = Math.max(this.o.accountLockMs, this.o.addressWindowMs);
    for (const map of [this.accounts, this.addresses]) for (const [k, b] of map) if (b.until <= now && now - b.last > horizon) map.delete(k);
  }
}

/**
 * Comprueba que los bytes son realmente de la imagen declarada. Sin esto, un cliente podría
 * guardar cualquier contenido etiquetado como `image/png`.
 */
export function sniffImage(data: Uint8Array): string | null {
  const at = (offset: number, ...bytes: number[]) => bytes.every((b, i) => data[offset + i] === b);
  const ascii = (offset: number, text: string) => [...text].every((c, i) => data[offset + i] === c.charCodeAt(0));
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (ascii(0, 'GIF87a') || ascii(0, 'GIF89a')) return 'image/gif';
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'image/webp';
  if (ascii(4, 'ftyp') && (ascii(8, 'avif') || ascii(8, 'avis'))) return 'image/avif';
  if (ascii(0, 'BM')) return 'image/bmp';
  return null;
}
