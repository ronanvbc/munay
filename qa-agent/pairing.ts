import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { normalizePairingCode, QA_PAIRING_ALPHABET } from '../shared/qaAgent';

export const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

/** Compara dos hashes sin revelar por el tiempo de respuesta cuántos caracteres coinciden. */
export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/**
 * Código de enlace de un solo uso. Caduca a los 10 minutos y se cambia tras 5 intentos fallidos o
 * después de usarse; cada código nuevo se muestra en la consola del agente (`onNewCode`).
 */
export class Pairing {
  private code = '';
  private expiresAt = 0;
  private attempts = 0;

  constructor(
    private onNewCode: (code: string, minutes: number) => void,
    private now: () => number = Date.now,
  ) {
    this.rotate();
  }

  /** El código tal como se muestra: «ABC-123». */
  get current(): string {
    return `${this.code.slice(0, 3)}-${this.code.slice(3)}`;
  }

  rotate() {
    this.code = Array.from({ length: 6 }, () => QA_PAIRING_ALPHABET[randomInt(QA_PAIRING_ALPHABET.length)]).join('');
    this.expiresAt = this.now() + CODE_MINUTES * 60_000;
    this.attempts = 0;
    this.onNewCode(this.current, CODE_MINUTES);
  }

  verify(raw: string): 'ok' | 'badCode' | 'codeExpired' | 'tooManyAttempts' {
    if (this.now() > this.expiresAt) {
      this.rotate();
      return 'codeExpired';
    }
    const given = Buffer.from(normalizePairingCode(raw));
    const expected = Buffer.from(this.code);
    if (given.length === expected.length && timingSafeEqual(given, expected)) {
      this.rotate();
      return 'ok';
    }
    if (++this.attempts >= MAX_ATTEMPTS) {
      this.rotate();
      return 'tooManyAttempts';
    }
    return 'badCode';
  }
}
