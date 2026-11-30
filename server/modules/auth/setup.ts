import { randomUUID } from 'node:crypto';
import type { UserRow } from '../../data/repo';
import type { AppContext } from '../context';

/** Ya existe al menos un usuario: la instalación inicial no se puede repetir. */
export class AlreadyInstalled extends Error {
  constructor() {
    super('Munay ya está configurado.');
  }
}

interface FirstAdmin {
  username: string;
  name: string;
  passwordHash: string;
}

/**
 * Crea el primer administrador y el grupo «General». La usan la pantalla de instalación web
 * (desarrollo) y el comando `crear-admin` (el instalador del servidor, para que la web nunca
 * quede abierta a que un desconocido cree el administrador antes que tú).
 *
 * Con E/S asíncrona, comprobar «no hay usuarios» e insertar no es atómico: el candado por proceso
 * y el usuario UNIQUE garantizan que solo una petición crea el administrador.
 */
export function installFirstAdmin(app: Pick<AppContext, 'repo' | 'createGroup' | 'audit'>, admin: FirstAdmin, via: string): Promise<UserRow> {
  const { repo } = app;
  return repo.withGroup('__setup__', async () => {
    if ((await repo.countUsers()) > 0) throw new AlreadyInstalled();
    const id = randomUUID();
    const now = Date.now();
    await repo.insertUser({ id, username: admin.username, name: admin.name, passwordHash: admin.passwordHash, isAdmin: true, now });
    const groupId = randomUUID();
    await app.createGroup(groupId, 'General', '#5b5bd6', now);
    await repo.setMemberships(id, [groupId]);
    const user = (await repo.user(id))!;
    await app.audit(user, 'Instalación inicial', `Administrador ${admin.name} (@${admin.username}) y grupo «General» (${via})`);
    return user;
  });
}
