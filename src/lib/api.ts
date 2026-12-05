import { ERROR_CODES, type ErrorCode, type ErrorParams } from '../../shared/errors';
import { errorText } from './i18n';

/** Error de la API: `code` se traduce al idioma de la persona; `message` es el texto del servidor. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: ErrorCode,
    public params?: ErrorParams,
  ) {
    super(message);
  }
}

interface ErrorBody {
  error?: string;
  code?: string;
  params?: ErrorParams;
}

const isErrorCode = (code: unknown): code is ErrorCode => typeof code === 'string' && (ERROR_CODES as readonly string[]).includes(code);

let onUnauthorized: () => void = () => undefined;

/** Called when the session expires or the account is deactivated. */
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function request<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const isBinary = body instanceof Blob;
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(method !== 'GET' ? { 'x-munay': '1' } : {}),
      ...(body !== undefined && !isBinary ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : isBinary ? body : JSON.stringify(body),
  });
  const data = (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : null;
  if (!res.ok) {
    if (res.status === 401 && path !== '/api/login') onUnauthorized();
    const body = (data ?? {}) as ErrorBody;
    throw new ApiError(res.status, body.error ?? `Error ${res.status}`, isErrorCode(body.code) ? body.code : undefined, body.params);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown, headers?: Record<string, string>) => request<T>('POST', path, body ?? {}, headers),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
};

/** Texto para mostrar: los errores con código, en el idioma actual; los demás, tal como llegan. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError && e.code) return errorText(e.code, e.params);
  return e instanceof Error ? e.message : String(e);
}
