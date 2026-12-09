import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from './app';
import { currentMode, loadEnv, migratorConfig, productionReview, requireSqlConfig, secretBoxFromEnv } from './config';

const mode = currentMode();
const envFile = loadEnv(mode);

// Own variable names: dev tools often set PORT for the web dev server.
const port = Number(process.env.MUNAY_PORT ?? 5174);
const host = process.env.MUNAY_HOST ?? '127.0.0.1';
const dist = resolve('dist');
/** Producción, o `npm run preview` (la web compilada con tu configuración local). */
const serveDist = mode === 'production' || process.argv.includes('--serve-dist');

async function main() {
  const db = requireSqlConfig(mode);

  if (mode === 'production') {
    const { errors, warnings } = productionReview(db);
    for (const w of warnings) console.warn(`Aviso: ${w}`);
    if (errors.length) {
      for (const e of errors) console.error(`Error: ${e}`);
      throw new Error(`Configuración de producción insegura (${envFile}). Corrige lo anterior antes de arrancar.`);
    }
  }

  if (serveDist && !existsSync(dist)) throw new Error('No existe dist/. Ejecuta antes npm run build.');

  const autoMigrate = process.env.MUNAY_AUTO_MIGRATE !== '0';
  if (autoMigrate) console.log(`Comprobando el esquema de «${db.database}»…`);
  const app = await createApp({
    db,
    migrate: autoMigrate,
    migrateDb: migratorConfig(db),
    log: (line) => console.log(line),
    staticDir: serveDist ? dist : undefined,
    secureCookies: process.env.MUNAY_SECURE_COOKIES === '1',
    trustProxy: process.env.MUNAY_TRUST_PROXY === '1',
    purgeOrphanImages: process.env.MUNAY_PURGE_ORPHAN_IMAGES === '1',
    secrets: secretBoxFromEnv(),
    qaAgentFile: resolve('dist-agent/munay-qa.mjs'),
  });

  app.server.listen(port, host, () => {
    console.log(`Munay (${mode}) en http://${host}:${port} · SQL Server ${db.server} / ${db.database}`);
  });

  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(signal, () => {
      void app.close().finally(() => process.exit(0));
    });
}

main().catch((e: unknown) => {
  // Nunca se imprime la configuración completa: podría incluir la contraseña.
  const message = e instanceof Error ? e.message : String(e);
  console.error(`No se pudo arrancar Munay: ${message}`);
  if (/Login failed|ELOGIN/i.test(message)) console.error(`→ Revisa MUNAY_SQL_USER y MUNAY_SQL_PASSWORD en ${envFile}.`);
  if (/ESOCKET|ETIMEOUT|instance|getaddrinfo|ECONNREFUSED/i.test(message))
    console.error('→ Comprueba MUNAY_SQL_SERVER, que el servicio «SQL Server Browser» esté iniciado (instancias con nombre) y que TCP/IP esté habilitado.');
  process.exit(1);
});
