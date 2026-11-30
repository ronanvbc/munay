import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sql from 'mssql';
import type { SqlConfig } from '../config';
import { ensureDatabase, poolConfig } from './repo';

/**
 * Migraciones de base de datos, al estilo Flyway:
 *
 * - `db/migrations/V###__descripcion.sql` → VERSIONADAS. Se aplican una sola vez, en orden, y
 *   quedan registradas. Una vez aplicadas no se editan (si cambian, se detiene con un error):
 *   cualquier cambio de tablas va en un archivo nuevo.
 * - `db/programmable/*.sql` → REPETIBLES (vistas y procedimientos con CREATE OR ALTER). Se
 *   reaplican solas cuando cambia su contenido.
 *
 * Cada archivo se ejecuta en una transacción: o entra completo o no entra nada. Los lotes se
 * separan con `GO` en una línea, igual que en SSMS.
 */

/**
 * Carpeta `db/` del proyecto. Se busca subiendo desde este archivo, así funciona igual desde el
 * código fuente (`server/data/`) que desde el servidor compilado (`dist-server/`, `dist-server/cli/`).
 */
function findDbDir(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, 'db', 'migrations'))) return join(dir, 'db');
    const parent = resolve(dir, '..');
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error('No se encontró la carpeta db/ con las migraciones (¿se copió junto a la aplicación?).');
}

const DB_DIR = findDbDir();
const VERSIONED = /^V(\d+)__(.+)\.sql$/i;

export interface ScriptFile {
  kind: 'versioned' | 'repeatable';
  /** Clave en la tabla de control: `V001` o `R:20_usuarios.sql`. */
  key: string;
  file: string;
  description: string;
  checksum: string;
  batches: string[];
}

export interface SchemaReport {
  applied: string[];
  pending: string[];
  /** Archivos versionados ya aplicados cuyo contenido cambió después. */
  modified: string[];
  databaseCreated: boolean;
}

const checksum = (text: string) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');

/** Divide un script en lotes por las líneas `GO` (como hace SSMS). */
export function splitBatches(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/^\s*GO\s*;?\s*$/gim)
    .map((b) => b.trim())
    .filter((b) => b && !/^(--[^\n]*\n?|\/\*[\s\S]*?\*\/\s*)*$/.test(b));
}

export function readScripts(dir = DB_DIR): ScriptFile[] {
  const load = (sub: string) => {
    const full = join(dir, sub);
    let names: string[] = [];
    try {
      names = readdirSync(full).filter((n) => n.toLowerCase().endsWith('.sql'));
    } catch {
      return [];
    }
    return names.map((name) => ({ name, text: readFileSync(join(full, name), 'utf8') }));
  };

  const versioned = load('migrations').map(({ name, text }) => {
    const m = VERSIONED.exec(name);
    if (!m) throw new Error(`db/migrations/${name}: el nombre debe ser V###__descripcion.sql`);
    return {
      kind: 'versioned' as const,
      key: `V${m[1].padStart(3, '0')}`,
      file: `migrations/${name}`,
      description: m[2].replace(/_/g, ' '),
      checksum: checksum(text),
      batches: splitBatches(text),
      order: Number(m[1]),
    };
  });
  const seen = new Set<string>();
  for (const v of versioned) {
    if (seen.has(v.key)) throw new Error(`Versión duplicada ${v.key} en db/migrations`);
    seen.add(v.key);
  }
  versioned.sort((a, b) => a.order - b.order);

  const repeatable = load('programmable')
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ name, text }) => ({
      kind: 'repeatable' as const,
      key: `R:${name}`,
      file: `programmable/${name}`,
      description: name.replace(/\.sql$/i, ''),
      checksum: checksum(text),
      batches: splitBatches(text),
    }));

  return [...versioned.map(({ order: _order, ...v }) => v), ...repeatable];
}

const CONTROL_TABLE = `
IF OBJECT_ID(N'dbo.schema_migrations', N'U') IS NULL
CREATE TABLE dbo.schema_migrations (
  script_key  NVARCHAR(200) NOT NULL CONSTRAINT pk_schema_migrations PRIMARY KEY,
  kind        NVARCHAR(20) NOT NULL,
  description NVARCHAR(400) NOT NULL,
  checksum    CHAR(64) NOT NULL,
  applied_at  DATETIME2(0) NOT NULL CONSTRAINT df_schema_migrations_at DEFAULT SYSUTCDATETIME(),
  applied_by  NVARCHAR(128) NOT NULL CONSTRAINT df_schema_migrations_by DEFAULT SUSER_SNAME()
)`;

async function plan(pool: sql.ConnectionPool, scripts: ScriptFile[]) {
  await pool.request().batch(CONTROL_TABLE);
  const done = new Map(
    (await pool.request().query<{ script_key: string; checksum: string }>('SELECT script_key, checksum FROM dbo.schema_migrations')).recordset.map((r) => [
      r.script_key,
      r.checksum,
    ]),
  );
  const pending: ScriptFile[] = [];
  const modified: string[] = [];
  for (const s of scripts) {
    const previous = done.get(s.key);
    if (previous === undefined) pending.push(s);
    else if (previous !== s.checksum) {
      if (s.kind === 'versioned') modified.push(s.file);
      else pending.push(s);
    }
  }
  return { pending, modified };
}

/** Lo que haría `schema:update`, sin cambiar nada. */
export async function schemaStatus(config: SqlConfig, scripts = readScripts()): Promise<SchemaReport> {
  const pool = await new sql.ConnectionPool(poolConfig(config, config.database)).connect();
  try {
    const { pending, modified } = await plan(pool, scripts);
    return { applied: [], pending: pending.map((s) => s.file), modified, databaseCreated: false };
  } finally {
    await pool.close();
  }
}

/**
 * Crea la base si no existe y aplica lo pendiente. Se puede ejecutar siempre: si todo está al día,
 * no hace nada.
 */
export async function updateSchema(config: SqlConfig, options: { log?: (line: string) => void; scripts?: ScriptFile[] } = {}): Promise<SchemaReport> {
  const log = options.log ?? (() => undefined);
  const scripts = options.scripts ?? readScripts();
  const databaseCreated = await ensureDatabase(config);
  if (databaseCreated) log(`Base de datos «${config.database}» creada.`);

  const pool = await new sql.ConnectionPool(poolConfig(config, config.database)).connect();
  try {
    const { pending, modified } = await plan(pool, scripts);
    if (modified.length)
      throw new Error(`Migraciones ya aplicadas fueron modificadas: ${modified.join(', ')}. No edites un archivo V### aplicado; crea uno nuevo con el cambio.`);

    const applied: string[] = [];
    for (const s of pending) {
      const t = new sql.Transaction(pool);
      await t.begin();
      try {
        for (const batch of s.batches) await new sql.Request(t).batch(batch);
        const record = new sql.Request(t);
        record.input('key', sql.NVarChar(200), s.key);
        record.input('kind', sql.NVarChar(20), s.kind);
        record.input('description', sql.NVarChar(400), s.description);
        record.input('checksum', sql.Char(64), s.checksum);
        await record.query(
          `MERGE dbo.schema_migrations AS t
           USING (SELECT @key AS script_key) AS s ON t.script_key = s.script_key
           WHEN MATCHED THEN UPDATE SET checksum = @checksum, description = @description, applied_at = SYSUTCDATETIME(), applied_by = SUSER_SNAME()
           WHEN NOT MATCHED THEN INSERT (script_key, kind, description, checksum) VALUES (@key, @kind, @description, @checksum);`,
        );
        await t.commit();
      } catch (e) {
        await t.rollback().catch(() => undefined);
        throw new Error(`Falló ${s.file}: ${e instanceof Error ? e.message : String(e)}`);
      }
      applied.push(s.file);
      log(`  ✓ ${s.file}`);
    }
    return { applied, pending: [], modified: [], databaseCreated };
  } finally {
    await pool.close();
  }
}
