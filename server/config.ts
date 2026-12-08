import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { SecretBox } from './security/secrets';

/** Conexión a SQL Server. Se lee del entorno (o de un archivo `.env*`), nunca del código. */
export interface SqlConfig {
  /** Equipo, con instancia opcional: `localhost\SQLEXPRESS`, `localhost`, `10.0.0.5,1433`. */
  server: string;
  database: string;
  /** Autenticación de SQL Server (el driver `tedious` no admite la de Windows integrada). */
  user: string;
  password: string;
  /** Cifrado TLS (en SSMS: «Encrypt: Mandatory»). */
  encrypt: boolean;
  /** Acepta el certificado autofirmado de una instalación local (en SSMS: «Trust Server Certificate»). */
  trustServerCertificate: boolean;
}

export type Mode = 'development' | 'production';

/**
 * Entorno en que corre el servidor:
 * - `MUNAY_ENV` manda si está definido;
 * - si no, `npm start` (flag `--production`) o `NODE_ENV=production` → producción;
 * - en cualquier otro caso, desarrollo.
 */
export function currentMode(env: NodeJS.ProcessEnv = process.env, argv = process.argv): Mode {
  const explicit = env.MUNAY_ENV?.trim().toLowerCase();
  if (explicit === 'production' || explicit === 'development') return explicit;
  return argv.includes('--production') || env.NODE_ENV === 'production' ? 'production' : 'development';
}

/**
 * Archivo de configuración de cada entorno. Están separados a propósito: producción nunca lee el
 * `.env` de tu equipo (con `sa`), y tu equipo nunca lee las credenciales de producción.
 */
export const envFileFor = (mode: Mode) => (mode === 'production' ? '.env.production' : '.env');

let loaded: string | null = null;

/**
 * Carga el archivo del entorno una sola vez si existe. Las variables ya definidas en el sistema
 * tienen prioridad: en un servidor se pueden inyectar sin ningún archivo en disco.
 */
export function loadEnv(mode: Mode = currentMode()) {
  if (loaded) return loaded;
  const file = resolve(envFileFor(mode));
  loaded = file;
  if (existsSync(file)) process.loadEnvFile(file);
  return file;
}

const flag = (v: string | undefined, fallback: boolean) => (v === undefined || v === '' ? fallback : /^(1|true|yes|si|sí)$/i.test(v));

/** Devuelve la configuración o `null` si falta lo mínimo (servidor). */
export function sqlConfigFromEnv(env: NodeJS.ProcessEnv = process.env): SqlConfig | null {
  if (env === process.env) loadEnv();
  const server = env.MUNAY_SQL_SERVER?.trim();
  if (!server) return null;
  return {
    server,
    database: env.MUNAY_SQL_DATABASE?.trim() || 'munay',
    user: env.MUNAY_SQL_USER?.trim() || 'sa',
    password: env.MUNAY_SQL_PASSWORD ?? '',
    encrypt: flag(env.MUNAY_SQL_ENCRYPT, true),
    trustServerCertificate: flag(env.MUNAY_SQL_TRUST_CERT, false),
  };
}

export function requireSqlConfig(mode: Mode = currentMode()): SqlConfig {
  const config = sqlConfigFromEnv();
  if (!config)
    throw new Error(
      `Falta la conexión a SQL Server. Copia .env.example como ${envFileFor(mode)} y rellena MUNAY_SQL_SERVER, MUNAY_SQL_USER y MUNAY_SQL_PASSWORD.`,
    );
  return config;
}

/**
 * Login para cambios de esquema (crear tablas, vistas y procedimientos). Opcional: si no se define,
 * se usa el de la aplicación. En producción conviene separarlos: la app solo con EXECUTE.
 */
export function migratorConfig(base: SqlConfig, env: NodeJS.ProcessEnv = process.env): SqlConfig {
  const user = env.MUNAY_SQL_MIGRATOR_USER?.trim();
  return user ? { ...base, user, password: env.MUNAY_SQL_MIGRATOR_PASSWORD ?? '' } : base;
}

/**
 * Llave con la que se cifran los secretos guardados en la base (la clave de API del agente).
 * null si no está definida: entonces no se pueden guardar claves. Una llave mal formada detiene el
 * arranque, para no descubrir el problema al ir a usarla.
 */
export function secretBoxFromEnv(env: NodeJS.ProcessEnv = process.env): SecretBox | null {
  if (env === process.env) loadEnv();
  const raw = env.MUNAY_SECRET_KEY?.trim();
  return raw ? SecretBox.fromBase64(raw) : null;
}

const ADMIN_LOGINS = new Set(['sa', 'admin', 'administrator', 'root']);

/** SQL Server en el mismo equipo (`localhost`, `127.0.0.1,1433`, `.\\SQLEXPRESS`…): la conexión no sale de él. */
export function isLocalSqlServer(server: string): boolean {
  const host = server.split(/[\\,]/)[0].trim().toLowerCase();
  return ['localhost', '127.0.0.1', '::1', '[::1]', '.', '(local)'].includes(host);
}

/**
 * Revisión previa al arranque en producción.
 * `errors` impiden arrancar; `warnings` se muestran pero no bloquean.
 */
export function productionReview(c: SqlConfig, env: NodeJS.ProcessEnv = process.env) {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (ADMIN_LOGINS.has(c.user.toLowerCase()))
    errors.push(`MUNAY_SQL_USER=${c.user}: no uses una cuenta de administrador del servidor. Crea un login propio con scripts/sql/crear-login-munay.sql.`);
  if (c.password.length < 16) errors.push('MUNAY_SQL_PASSWORD: usa una contraseña de al menos 16 caracteres.');
  if (!c.encrypt) errors.push('MUNAY_SQL_ENCRYPT=false: la conexión con la base debe ir cifrada.');
  // Con SQL Server en el mismo equipo, su certificado autofirmado no es un riesgo: nadie puede
  // interponerse en una conexión que no sale del servidor.
  if (c.trustServerCertificate && !isLocalSqlServer(c.server))
    warnings.push(
      'MUNAY_SQL_TRUST_CERT=true acepta cualquier certificado del servidor SQL (riesgo de suplantación). Instala un certificado válido y déjalo en false.',
    );
  if (env.MUNAY_SECURE_COOKIES !== '1')
    warnings.push('MUNAY_SECURE_COOKIES no es 1: publica Munay detrás de HTTPS y actívalo para que la cookie de sesión solo viaje cifrada.');
  if ((env.MUNAY_HOST ?? '127.0.0.1') === '0.0.0.0' && env.MUNAY_SECURE_COOKIES !== '1')
    warnings.push('MUNAY_HOST=0.0.0.0 sin HTTPS expone el inicio de sesión sin cifrar en la red.');
  if (env.MUNAY_SECURE_COOKIES === '1' && env.MUNAY_TRUST_PROXY !== '1')
    warnings.push(
      'MUNAY_TRUST_PROXY no es 1: detrás del proxy HTTPS todas las peticiones parecen venir de 127.0.0.1 y el bloqueo de intentos de inicio de sesión afectaría a todos a la vez.',
    );
  if (!env.MUNAY_SECRET_KEY?.trim())
    warnings.push('MUNAY_SECRET_KEY no está definida: no se podrá guardar la clave de API del agente de IA. Genera una con: openssl rand -base64 32');
  if (env.MUNAY_PURGE_ORPHAN_IMAGES === '1') warnings.push('MUNAY_PURGE_ORPHAN_IMAGES=1 borra imágenes de forma irreversible: ten copias de seguridad.');

  return { errors, warnings };
}
