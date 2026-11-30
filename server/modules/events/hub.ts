import type { ServerResponse } from 'node:http';
import type { Id } from '../../../shared/types';

/** Live connections per user for Server-Sent Events. */
export class EventHub {
  private clients = new Map<Id, Set<ServerResponse>>();
  /**
   * Contador monótono de eventos. Cada evento viaja con su `seq` (y con el `id:` de SSE), así el
   * cliente puede descartar el eco de sus propias escrituras y retomar desde el último visto.
   */
  private seq = 0;
  /**
   * Identifica este proceso. Al reiniciar, el contador vuelve a 1; la época permite al cliente
   * darse cuenta y reiniciar su propio `seq` en vez de descartar eventos nuevos.
   */
  readonly epoch = `${Date.now()}`;

  /** Pestañas abiertas por persona; más allá se cierra la más antigua (evita agotar sockets). */
  static readonly MAX_STREAMS_PER_USER = 8;

  /** Se llama cuando alguien abre su primera pestaña o cierra la última (presencia «En línea»). */
  onPresence: (userId: Id, online: boolean) => void = () => undefined;

  add(userId: Id, res: ServerResponse) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 2000\n\n');
    res.write(': conectado\n\n');
    const set = this.clients.get(userId) ?? new Set();
    const wasOffline = set.size === 0;
    set.add(res);
    this.clients.set(userId, set);
    if (wasOffline) this.onPresence(userId, true);
    if (set.size > EventHub.MAX_STREAMS_PER_USER) {
      const oldest = set.values().next().value;
      if (oldest) {
        set.delete(oldest);
        oldest.end();
      }
    }
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 25_000);
    res.on('close', () => {
      clearInterval(heartbeat);
      if (set.delete(res) && set.size === 0 && this.clients.get(userId) === set) {
        this.clients.delete(userId);
        this.onPresence(userId, false);
      }
    });
  }

  /** Returns the sequence number of the event, so a handler can report it in its own response. */
  send(userIds: Iterable<Id>, type: string, data: Record<string, unknown> = {}): number {
    const seq = ++this.seq;
    const payload = `id: ${seq}\ndata: ${JSON.stringify({ type, seq, epoch: this.epoch, ...data })}\n\n`;
    for (const id of new Set(userIds)) for (const res of this.clients.get(id) ?? []) res.write(payload);
    return seq;
  }

  sendAll(type: string): number {
    return this.send(this.clients.keys(), type);
  }

  /** Corta los flujos de alguien (cuenta desactivada o contraseña restablecida). */
  disconnect(userId: Id) {
    const set = this.clients.get(userId);
    this.clients.delete(userId);
    for (const res of set ?? []) res.end();
    if (set?.size) this.onPresence(userId, false);
  }

  streamCount(userId: Id) {
    return this.clients.get(userId)?.size ?? 0;
  }

  closeAll() {
    for (const set of this.clients.values()) for (const res of set) res.end();
    this.clients.clear();
  }
}
