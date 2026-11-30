import { randomBytes } from 'node:crypto';
import { sqlConfigFromEnv, type SqlConfig } from '../config';

/**
 * Configuración para pruebas: el mismo servidor de `.env` pero una base desechable con nombre
 * aleatorio, que cada prueba crea y borra. Devuelve null si no hay SQL Server configurado
 * (las pruebas de base de datos se omiten).
 */
export function testDbConfig(): SqlConfig | null {
  const base = sqlConfigFromEnv();
  return base?.password ? { ...base, database: `munay_test_${randomBytes(4).toString('hex')}` } : null;
}
