import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Cifrado de secretos guardados en la base (por ahora, la clave de API del agente de IA).
 *
 * AES-256-GCM con la llave MUNAY_SECRET_KEY, que vive en la configuración del servidor y nunca en
 * la base: una copia de seguridad robada solo contiene texto cifrado. GCM además detecta cualquier
 * alteración, y el «propósito» (AAD) impide reutilizar un valor cifrado en otro campo.
 *
 * Formato guardado: v1.<iv>.<etiqueta>.<cifrado> (base64), para poder cambiar de esquema sin
 * romper los valores antiguos.
 */
const VERSION = 'v1';
const KEY_BYTES = 32;

export class SecretBox {
  private constructor(private readonly key: Buffer) {}

  /** Llave en base64 de 32 bytes (`openssl rand -base64 32`). Lanza un error si no lo es. */
  static fromBase64(raw: string): SecretBox {
    const key = Buffer.from(raw.trim(), 'base64');
    if (key.length !== KEY_BYTES || key.toString('base64') !== raw.trim())
      throw new Error('MUNAY_SECRET_KEY debe ser una llave de 32 bytes en base64. Genera una con: openssl rand -base64 32');
    return new SecretBox(key);
  }

  seal(plain: string, purpose: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(purpose, 'utf8'));
    const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return [VERSION, iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join('.');
  }

  /** Descifra; lanza un error si el valor fue alterado, es de otro propósito o se cifró con otra llave. */
  open(sealed: string, purpose: string): string {
    const [version, iv, tag, data] = sealed.split('.');
    if (version !== VERSION || !iv || !tag || data === undefined) throw new Error('Secreto con un formato desconocido.');
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'));
    decipher.setAAD(Buffer.from(purpose, 'utf8'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  }
}
