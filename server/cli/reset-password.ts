/**
 * Restablece la contraseña de un usuario directamente en la base de datos.
 *
 *   npm run reset-password -- ana
 *
 * Pide la nueva contraseña sin mostrarla en pantalla (no queda en el historial de la terminal),
 * la guarda con scrypt, cierra todas las sesiones abiertas de ese usuario y lo deja en la auditoría.
 * Usa la configuración del entorno actual (.env en local; MUNAY_ENV=production para producción).
 */
import { randomUUID } from 'node:crypto';
import { hashPassword, passwordProblem } from '../security/auth';
import { requireSqlConfig } from '../config';
import { Repo } from '../data/repo';
import { askHidden as ask } from './prompt';

async function main() {
  const username = process.argv[2]?.trim();
  if (!username) throw new Error('Indica el usuario: npm run reset-password -- <usuario>');

  const repo = await Repo.open(requireSqlConfig());
  try {
    const user = await repo.userByUsername(username);
    if (!user) throw new Error(`No existe el usuario «${username}».`);

    const password = await ask(`Nueva contraseña para ${user.name} (@${user.username}): `);
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem.message);
    if ((await ask('Repítela: ')) !== password) throw new Error('Las contraseñas no coinciden.');

    await repo.updateUser(user.id, { passwordHash: await hashPassword(password), active: true });
    await repo.deleteSessionsOf(user.id);
    await repo.insertAudit(randomUUID(), Date.now(), null, 'Contraseña restablecida', `@${user.username} desde la línea de comandos`);
    console.log(`Listo. @${user.username} ya puede entrar con la nueva contraseña (sus sesiones abiertas se cerraron).`);
  } finally {
    await repo.close();
  }
}

main().catch((e: unknown) => {
  console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
