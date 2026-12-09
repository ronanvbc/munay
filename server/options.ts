import type { SqlConfig } from './config';
import type { SecretBox } from './security/secrets';

/** Opciones con las que se crea la aplicación (ver `index.ts`). */
export interface AppOptions {
  /** Conexión a SQL Server (ver `.env.example`). */
  db: SqlConfig;
  /** Crea la base y aplica las migraciones pendientes antes de arrancar (por defecto sí). */
  migrate?: boolean;
  /** Login para los cambios de esquema, si es distinto del de la app (que puede tener solo EXECUTE). */
  migrateDb?: SqlConfig;
  /** Dónde informar de las migraciones aplicadas. */
  log?: (line: string) => void;
  /** Built client to serve (production). */
  staticDir?: string;
  /** Interval for housekeeping (expired sessions, old notifications, orphan images). 0 disables the timer. */
  maintenanceMs?: number;
  /** Delete images nothing references (older than a day). Off by default: deleting is irreversible. */
  purgeOrphanImages?: boolean;
  /** Adds the Secure flag to the session cookie (enable behind HTTPS). */
  secureCookies?: boolean;
  /** Munay está detrás de un proxy inverso en el mismo equipo (Caddy): ver http/clientIp.ts. */
  trustProxy?: boolean;
  /** Agente local de Automatización QA que se ofrece para descargar (dist-agent/munay-qa.mjs). */
  qaAgentFile?: string;
  /** Cifra los secretos guardados en la base (MUNAY_SECRET_KEY). Sin ella no se guardan claves de API. */
  secrets?: SecretBox | null;
}
