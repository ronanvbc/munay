import { HANDLED, type RouteDef } from '../../http/request';
import type { AppContext } from '../context';

/** Flujo de eventos en tiempo real (SSE) de cada pestaña abierta. */
export function eventRoutes({ hub }: AppContext): RouteDef[] {
  return [
    [
      'GET',
      '/api/events',
      'user',
      (r) => {
        hub.add(r.user!.id, r.res);
        return HANDLED;
      },
    ],
  ];
}
