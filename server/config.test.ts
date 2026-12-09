import { describe, expect, it } from 'vitest';
import { currentMode, envFileFor, isLocalSqlServer, productionReview, secretBoxFromEnv, sqlConfigFromEnv, type SqlConfig } from './config';

/** Llave de cifrado válida (32 bytes en base64) para las pruebas. */
const KEY = Buffer.alloc(32, 7).toString('base64');

const safe: SqlConfig = {
  server: 'sql01\\PROD',
  database: 'munay',
  user: 'munay_app',
  password: 'x'.repeat(24),
  encrypt: true,
  trustServerCertificate: false,
};

describe('entornos', () => {
  it('npm start y NODE_ENV=production son producción; MUNAY_ENV manda', () => {
    expect(currentMode({}, ['node', 'index.ts'])).toBe('development');
    expect(currentMode({}, ['node', 'index.ts', '--production'])).toBe('production');
    expect(currentMode({ NODE_ENV: 'production' }, [])).toBe('production');
    expect(currentMode({ MUNAY_ENV: 'development' }, ['--production'])).toBe('development');
  });

  it('cada entorno lee su propio archivo', () => {
    expect(envFileFor('development')).toBe('.env');
    expect(envFileFor('production')).toBe('.env.production');
  });

  it('sin certificado de confianza por defecto', () => {
    const c = sqlConfigFromEnv({ MUNAY_SQL_SERVER: 'x', MUNAY_SQL_PASSWORD: 'p' })!;
    expect(c.trustServerCertificate).toBe(false);
    expect(c.encrypt).toBe(true);
    expect(sqlConfigFromEnv({})).toBeNull();
  });
});

describe('revisión de producción', () => {
  it('una configuración correcta no tiene errores ni avisos', () => {
    expect(productionReview(safe, { MUNAY_SECURE_COOKIES: '1', MUNAY_TRUST_PROXY: '1', MUNAY_SECRET_KEY: KEY })).toEqual({ errors: [], warnings: [] });
  });

  it('bloquea sa, contraseñas cortas y conexión sin cifrar', () => {
    const { errors } = productionReview({ ...safe, user: 'sa', password: 'corta', encrypt: false }, { MUNAY_SECURE_COOKIES: '1' });
    expect(errors).toHaveLength(3);
    expect(errors.join(' ')).toMatch(/sa/);
  });

  it('avisa (sin bloquear) de certificado no verificado y cookies sin HTTPS', () => {
    const { errors, warnings } = productionReview({ ...safe, trustServerCertificate: true }, { MUNAY_HOST: '0.0.0.0', MUNAY_SECRET_KEY: KEY });
    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(3);
  });

  it('con SQL Server en el mismo equipo, el certificado autofirmado no es un aviso', () => {
    const local = { ...safe, server: '127.0.0.1,1433', trustServerCertificate: true };
    expect(productionReview(local, { MUNAY_SECURE_COOKIES: '1', MUNAY_TRUST_PROXY: '1', MUNAY_SECRET_KEY: KEY })).toEqual({ errors: [], warnings: [] });
    for (const s of ['localhost', 'LOCALHOST\\SQLEXPRESS', '.\\SQLEXPRESS', '(local)', '127.0.0.1']) expect(isLocalSqlServer(s)).toBe(true);
    for (const s of ['sql01\\PROD', '10.0.0.5,1433', 'localhost.evil.example']) expect(isLocalSqlServer(s)).toBe(false);
  });

  it('detrás del proxy HTTPS avisa si falta MUNAY_TRUST_PROXY', () => {
    const { warnings } = productionReview(safe, { MUNAY_SECURE_COOKIES: '1' });
    expect(warnings.join(' ')).toMatch(/MUNAY_TRUST_PROXY/);
  });
});

describe('llave de cifrado de secretos', () => {
  it('sin MUNAY_SECRET_KEY munay arranca, pero avisa de que no podrá guardar claves de API', () => {
    expect(secretBoxFromEnv({})).toBeNull();
    const { errors, warnings } = productionReview(safe, { MUNAY_SECURE_COOKIES: '1', MUNAY_TRUST_PROXY: '1' });
    expect(errors).toEqual([]);
    expect(warnings).toEqual([expect.stringContaining('MUNAY_SECRET_KEY')]);
  });

  it('una llave mal formada detiene el arranque con una explicación', () => {
    expect(secretBoxFromEnv({ MUNAY_SECRET_KEY: KEY })).not.toBeNull();
    expect(() => secretBoxFromEnv({ MUNAY_SECRET_KEY: 'contraseña-cualquiera' })).toThrow(/openssl rand -base64 32/);
  });
});
