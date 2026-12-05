import type { ErrorCode, ErrorParams } from '../../shared/errors';

/**
 * Error con código HTTP para el cliente. `code` (shared/errors.ts) es lo que la web traduce al
 * idioma de cada persona; `message` es el texto en español para quien use la API directamente y
 * para los errores que todavía no tienen código.
 */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: ErrorCode,
    public params?: ErrorParams,
  ) {
    super(message);
  }
}
