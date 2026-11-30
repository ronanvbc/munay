/**
 * Gestión del esquema de la base de datos.
 *
 *   npm run schema:update   → crea la base si falta y aplica migraciones, vistas y procedimientos pendientes
 *   npm run schema:status   → muestra lo pendiente sin cambiar nada
 *
 * Usa la configuración del entorno (.env en local; MUNAY_ENV=production para .env.production).
 * Si existen MUNAY_SQL_MIGRATOR_USER / MUNAY_SQL_MIGRATOR_PASSWORD, se usan en lugar del login de
 * la aplicación: así la app puede tener solo permiso EXECUTE y los cambios de esquema otro login.
 */
import { currentMode, envFileFor, loadEnv, migratorConfig, requireSqlConfig } from '../config';
import { readScripts, schemaStatus, updateSchema } from '../data/schema';

async function main() {
  const mode = currentMode();
  loadEnv(mode);
  const command = process.argv[2] ?? 'update';
  const config = migratorConfig(requireSqlConfig(mode));
  console.log(`Entorno: ${mode} (${envFileFor(mode)}) · ${config.server} / ${config.database} · login ${config.user}`);

  if (command === 'status') {
    const scripts = readScripts();
    const report = await schemaStatus(config, scripts);
    console.log(`Scripts: ${scripts.length} (${scripts.filter((s) => s.kind === 'versioned').length} versionados)`);
    if (report.modified.length) console.log(`MODIFICADOS tras aplicarse (error): ${report.modified.join(', ')}`);
    console.log(report.pending.length ? `Pendientes:\n${report.pending.map((p) => `  · ${p}`).join('\n')}` : 'Todo al día.');
    return;
  }
  if (command !== 'update') throw new Error(`Comando desconocido «${command}». Usa update o status.`);

  const report = await updateSchema(config, { log: (l) => console.log(l) });
  console.log(report.applied.length ? `Aplicados ${report.applied.length} script(s).` : 'Todo al día: no había nada pendiente.');
}

main().catch((e: unknown) => {
  console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
