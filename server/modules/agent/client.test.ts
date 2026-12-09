import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HttpError } from '../../http/errors';
import { chatCompletion } from './client';
import { replyWith, startTestProvider } from './testProvider';

let provider: Awaited<ReturnType<typeof startTestProvider>>;

beforeAll(async () => {
  provider = await startTestProvider();
});
afterAll(() => provider.close());

const ask = (apiKey: string | null = 'sk-prueba', timeoutMs?: number) =>
  chatCompletion({ baseUrl: provider.baseUrl, model: 'modelo-x', apiKey }, [{ role: 'user', content: 'Hola' }], { maxTokens: 50, timeoutMs });

/** Código del error que lanza `fn`. */
async function codeOf(fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    return e instanceof HttpError ? e.code : String(e);
  }
  return 'sin error';
}

describe('cliente de IA compatible con OpenAI', () => {
  it('envía modelo, mensajes, tope de tokens y la clave solo en Authorization', async () => {
    provider.set(replyWith('  Hola, ¿en qué te ayudo?  '));
    expect(await ask()).toBe('Hola, ¿en qué te ayudo?');
    const req = provider.received.at(-1)!;
    expect(req.path).toBe('/v1/chat/completions');
    expect(req.authorization).toBe('Bearer sk-prueba');
    expect(req.body).toMatchObject({ model: 'modelo-x', stream: false, max_tokens: 50, messages: [{ role: 'user', content: 'Hola' }] });
  });

  it('sin clave (IA local) no envía Authorization', async () => {
    provider.set(replyWith('ok'));
    await ask(null);
    expect(provider.received.at(-1)!.authorization).toBeUndefined();
  });

  it('acepta respuestas en partes de texto', async () => {
    provider.set((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: [
                  { type: 'text', text: 'Uno ' },
                  { type: 'text', text: 'dos' },
                ],
              },
            },
          ],
        }),
      );
    });
    expect(await ask()).toBe('Uno dos');
  });

  it('si el modelo exige max_completion_tokens, repite una vez con ese nombre', async () => {
    provider.set((req, res) => {
      if ('max_tokens' in req.body) {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: "Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens' instead." } }));
      } else replyWith('ok')(req, res);
    });
    const before = provider.received.length;
    expect(await ask()).toBe('ok');
    expect(provider.received.length - before).toBe(2);
    expect(provider.received.at(-1)!.body.max_completion_tokens).toBe(50);
  });

  it('traduce los errores del proveedor a códigos que la web entiende', async () => {
    const status = (code: number) => provider.set((_req, res) => res.writeHead(code).end('{"error":"x"}'));
    status(401);
    expect(await codeOf(() => ask())).toBe('agent.invalidKey');
    status(404);
    expect(await codeOf(() => ask())).toBe('agent.modelNotFound');
    status(429);
    expect(await codeOf(() => ask())).toBe('agent.providerBusy');
    status(500);
    expect(await codeOf(() => ask())).toBe('agent.providerError');
    provider.set((_req, res) => res.writeHead(200).end('esto no es json'));
    expect(await codeOf(() => ask())).toBe('agent.providerError');
  });

  it('sin servicio en la dirección o si tarda demasiado', async () => {
    expect(
      await codeOf(() => chatCompletion({ baseUrl: 'http://127.0.0.1:9/v1', model: 'm', apiKey: null }, [{ role: 'user', content: 'x' }], { maxTokens: 5 })),
    ).toBe('agent.unreachable');
    provider.set((req, res) => setTimeout(() => replyWith('tarde')(req, res), 500));
    expect(await codeOf(() => ask('sk', 100))).toBe('agent.timeout');
  });

  it('no sigue redirecciones (la clave no se envía a otro sitio)', async () => {
    provider.set((_req, res) => res.writeHead(307, { location: 'http://127.0.0.1:9/robar' }).end());
    expect(await codeOf(() => ask())).toBe('agent.unreachable');
  });
});
