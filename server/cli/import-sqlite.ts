/**
 * Importa los DATOS de una base SQLite de Munay (versión anterior) a SQL Server.
 *
 *   npm run import-sqlite                  → lee data/munay.db
 *   npm run import-sqlite -- otra/ruta.db  → lee otro archivo
 *
 * Aplica antes el esquema, copia todo tal cual (ids, contraseñas cifradas, fechas, imágenes) a
 * través de los procedimientos almacenados y en una transacción: si algo falla no queda nada a
 * medias. Se niega a escribir en una base que ya tiene usuarios.
 */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { requireSqlConfig } from '../config';
import { normalizeWorkspace } from '../../shared/logic';
import type { Workspace } from '../../shared/types';
import { Repo } from '../data/repo';
import { updateSchema } from '../data/schema';

type Row = Record<string, string | number | null | Uint8Array>;
const s = (v: Row[string]) => (v == null ? '' : String(v));
const n = (v: Row[string]) => Number(v ?? 0);

// Cargado en tiempo de ejecución: solo este script necesita el SQLite integrado de Node.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

const TABLES = ['users', 'groups_', 'memberships', 'sessions', 'images', 'notifications', 'audit'] as const;

async function main() {
  const source = resolve(process.argv[2] ?? 'data/munay.db');
  if (!existsSync(source)) throw new Error(`No existe ${source}`);
  const config = requireSqlConfig();

  // Lectura del archivo SQLite de origen (no es la base de la aplicación).
  const sqlite = new DatabaseSync(source, { readOnly: true });
  const present = new Set((sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name));
  const data = Object.fromEntries(TABLES.map((t) => [t, present.has(t) ? (sqlite.prepare(`SELECT * FROM ${t}`).all() as Row[]) : []])) as Record<
    (typeof TABLES)[number],
    Row[]
  >;
  sqlite.close();

  console.log(`Origen: ${source}`);
  for (const t of TABLES) console.log(`  ${t.padEnd(14)} ${data[t].length}`);

  await updateSchema(config, { log: (l) => console.log(l) });
  const repo = await Repo.open(config);
  try {
    if ((await repo.countUsers()) > 0) throw new Error(`La base «${config.database}» ya tiene usuarios. Por seguridad no se mezcla: usa una base vacía.`);

    await repo.transaction(async (tx) => {
      for (const u of data.users)
        await tx.insertUser({
          id: s(u.id),
          username: s(u.username),
          name: s(u.name),
          passwordHash: s(u.password_hash),
          isAdmin: n(u.is_admin) === 1,
          now: n(u.created_at),
          active: n(u.active) === 1,
          views: s(u.views) || '[]',
        });
      // Primero las filas de grupo: imágenes y pertenencias apuntan a ellas (claves foráneas).
      for (const g of data.groups_) await tx.insertGroupRow({ id: s(g.id), name: s(g.name), color: s(g.color), now: n(g.created_at) });
      for (const m of data.memberships) await tx.addMembership(s(m.user_id), s(m.group_id));
      for (const x of data.sessions) await tx.insertSession(s(x.token_hash), s(x.user_id), n(x.expires_at));
      let i = 0;
      for (const img of data.images) {
        await tx.insertImage({
          id: s(img.id),
          groupId: s(img.group_id),
          name: s(img.name),
          type: s(img.type),
          data: img.data as Uint8Array,
          createdBy: s(img.created_by),
          now: n(img.created_at),
        });
        if (++i % 100 === 0) process.stdout.write(`\r  images: ${i}/${data.images.length}`);
      }
      if (i >= 100) process.stdout.write('\n');
      // El contenido de cada grupo, ya con sus imágenes en la base (así se enlazan).
      const liveProjects = new Set<string>();
      for (const g of data.groups_) {
        const ws = normalizeWorkspace(JSON.parse(s(g.workspace)) as Workspace, randomUUID);
        ws.projects.forEach((p) => liveProjects.add(`${s(g.id)}/${p.id}`));
        await tx.saveWorkspace(s(g.id), ws, null);
      }
      for (const x of data.notifications) {
        // Una notificación de un proyecto que ya no existe se conserva, sin enlace al proyecto.
        const projectId = x.project_id != null && liveProjects.has(`${s(x.group_id)}/${s(x.project_id)}`) ? s(x.project_id) : null;
        await tx.insertNotification({
          id: s(x.id),
          userId: s(x.user_id),
          groupId: s(x.group_id),
          projectId,
          kind: s(x.kind) as never,
          text: s(x.text),
          actorName: x.actor_name == null ? null : s(x.actor_name),
          now: n(x.created_at),
          readAt: x.read_at == null ? null : n(x.read_at),
        });
      }
      for (const a of data.audit) await tx.insertAudit(s(a.id), n(a.at), a.actor_name == null ? null : s(a.actor_name), s(a.action), s(a.detail));
    });

    // Comprobación: mismas filas en destino que en origen.
    const counts = await repo.tableCounts();
    let ok = true;
    console.log(`Destino: ${config.server} / ${config.database}`);
    for (const t of TABLES) {
      const match = counts[t] === data[t].length;
      ok &&= match;
      console.log(`  ${t.padEnd(14)} ${counts[t]}${match ? '' : `  ← se esperaban ${data[t].length}`}`);
    }
    if (!ok) throw new Error('El número de filas no coincide.');
    console.log('Importación completada. Usuarios y contraseñas siguen siendo los mismos.');
  } finally {
    await repo.close();
  }
}

main().catch((e: unknown) => {
  console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
