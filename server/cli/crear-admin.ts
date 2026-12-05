/**
 * Crea el primer administrador de una instalación nueva desde la terminal del servidor:
 *
 *   npm run crear-admin                       (en tu equipo)
 *   node dist-server/cli/crear-admin.js       (en el servidor; lo ejecuta deploy/instalar.sh)
 *
 * En un servidor con IP pública, la pantalla web de instalación quedaría abierta hasta que alguien
 * la use, y los robots rastrean las IP nuevas en minutos. Así el administrador se crea por SSH,
 * con la contraseña sin eco en pantalla y fuera de cualquier chat o historial.
 *
 * Si ya hay usuarios no hace nada (el instalador se puede repetir sin riesgo).
 */
import { hashPassword, passwordProblem } from '../security/auth';
import { requireSqlConfig } from '../config';
import { Repo } from '../data/repo';
import { createContext, USERNAME } from '../modules/context';
import { installFirstAdmin } from '../modules/auth/setup';
import { askHidden, askVisible } from './prompt';

async function main() {
  const db = requireSqlConfig();
  const repo = await Repo.open(db);
  try {
    if ((await repo.countUsers()) > 0) {
      console.log('Munay ya tiene usuarios: no se crea otro administrador. Para una contraseña olvidada usa reset-password.');
      return;
    }
    console.log('Crea la cuenta de administrador de Munay.');
    const username = (await askVisible('Usuario (3-32 letras, números, . _ -): ')).trim();
    if (!USERNAME.test(username)) throw new Error('Usuario: 3-32 letras, números, punto, guion o guion bajo.');
    const name = (await askVisible('Tu nombre: ')).trim();
    if (!name || name.length > 200) throw new Error('Indica tu nombre.');
    const password = await askHidden('Contraseña (no se ve al escribir): ');
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem.message);
    if ((await askHidden('Repítela: ')) !== password) throw new Error('Las contraseñas no coinciden.');

    const app = createContext({ db }, repo);
    await installFirstAdmin(app, { username, name, passwordHash: await hashPassword(password) }, 'desde la terminal');
    console.log(`Listo. @${username} es administrador y ya puede entrar.`);
  } finally {
    await repo.close();
  }
}

main().catch((e: unknown) => {
  console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
