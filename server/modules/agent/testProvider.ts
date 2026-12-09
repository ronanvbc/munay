import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Petición que recibió el proveedor falso, para comprobar qué envió munay. */
interface ReceivedRequest {
  path: string;
  authorization: string | undefined;
  body: Record<string, unknown>;
}

type Reply = (req: ReceivedRequest, res: ServerResponse) => void;

/** Respuesta normal de /chat/completions con el texto indicado. */
export const replyWith =
  (text: string): Reply =>
  (_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }] }));
  };

/**
 * Proveedor de IA «compatible con OpenAI» de mentira, en un puerto libre de 127.0.0.1: para probar
 * el agente sin internet ni claves reales. `reply` decide qué contesta en cada petición.
 */
export async function startTestProvider(reply: Reply = replyWith('Hola desde la IA de prueba')) {
  const received: ReceivedRequest[] = [];
  let current = reply;
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      } catch {
        // Cuerpo no JSON: se registra vacío.
      }
      const r = { path: req.url ?? '', authorization: req.headers.authorization, body };
      received.push(r);
      current(r, res);
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    received,
    /** Cambia lo que contesta a partir de ahora. */
    set(next: Reply) {
      current = next;
    },
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}
