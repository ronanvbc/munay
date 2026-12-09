import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import sql from 'mssql';
import { normalizeWorkspace } from '../../shared/logic';
import { parseNotificationMessage, type NotificationMessage } from '../../shared/notify';
import type { AgentKind } from '../../shared/agent';
import type { QaFramework, QaRepo, QaRepoInput } from '../../shared/qa';
import { isLanguage, type Language } from '../../shared/languages';
import type { AuditEntry, Id, Notification, NotificationKind, SavedView, User, Workspace } from '../../shared/types';
import type { SqlConfig } from '../config';
import { workspaceFromRows, workspacePayload } from './workspaceRows';

export interface UserRow {
  id: Id;
  username: string;
  name: string;
  password_hash: string;
  is_admin: number;
  active: number;
  created_at: number;
  views: string;
  last_seen_at?: number | null;
  ui_language?: string | null;
}

export interface GroupRow {
  id: Id;
  group_key: string | null;
  name: string;
  color: string;
  created_at: number;
}

export interface AttachmentRow {
  id: Id;
  group_id: Id;
  name: string;
  type: string;
  size: number;
  data?: Uint8Array;
}

export interface ImageRow {
  id: Id;
  group_id: Id;
  name: string;
  type: string;
  data: Uint8Array;
}

type Param = string | number | null | undefined | Uint8Array;
type Params = Record<string, Param>;

/** Columnas BIGINT: el driver las devuelve como texto para no perder precisión; aquí caben en un number. */
const NUMERIC = new Set(['created_at', 'updated_at', 'deleted_at', 'expires_at', 'at', 'read_at', 'last_seen_at', 'size']);

const DB_NAME = /^[A-Za-z0-9_]{1,100}$/;
// Ordenación y comparación en español, igual en Windows y en Linux (SQL Server en Linux usa
// SQL_Latin1_General_CP1_CI_AS por defecto). La instalación de Linux pone el servidor en la misma.
const DB_COLLATION = 'Modern_Spanish_CI_AS';

/** `KAEDE\SQLEXPRESS` → equipo + instancia; `host,1433` → equipo + puerto. */
export function parseServer(server: string): { server: string; instanceName?: string; port?: number } {
  const [host, port] = server.split(',');
  const [name, instanceName] = host.split('\\');
  return { server: name.trim() || 'localhost', instanceName: instanceName?.trim() || undefined, port: port ? Number(port) : undefined };
}

export function poolConfig(c: SqlConfig, database: string): sql.config {
  const s = parseServer(c.server);
  return {
    server: s.server,
    port: s.port,
    database,
    user: c.user,
    password: c.password,
    pool: { max: 10, min: 0, idleTimeoutMillis: 30_000 },
    connectionTimeout: 15_000,
    requestTimeout: 60_000,
    options: {
      instanceName: s.instanceName,
      encrypt: c.encrypt,
      trustServerCertificate: c.trustServerCertificate,
      // Una IP no puede ir como nombre TLS (RFC 6066; Node avisa y dejará de aceptarlo). Si el
      // certificado no se verifica (SQL Server local, autofirmado), el nombre es indiferente.
      ...(c.trustServerCertificate && isIP(s.server) ? { serverName: 'localhost' } : {}),
      enableArithAbort: true,
    },
  };
}

function checkName(database: string) {
  if (!DB_NAME.test(database)) throw new Error(`Nombre de base de datos no válido: ${database}`);
}

/** Abre una conexión a `master` para crear o borrar bases (administración del servidor). */
async function withMaster<T>(c: SqlConfig, fn: (pool: sql.ConnectionPool) => Promise<T>): Promise<T> {
  const pool = await new sql.ConnectionPool(poolConfig(c, 'master')).connect();
  try {
    return await fn(pool);
  } finally {
    await pool.close();
  }
}

/**
 * Crea la base si no existe. Devuelve true si la creó. Si el login no tiene permiso para verla o
 * crearla (producción, donde la crea el DBA), deja que la conexión posterior informe del problema.
 */
export async function ensureDatabase(c: SqlConfig): Promise<boolean> {
  checkName(c.database);
  return withMaster(c, async (pool) => {
    const r = await pool
      .request()
      .batch<{ created: number }>(
        `IF DB_ID(N'${c.database}') IS NULL BEGIN CREATE DATABASE [${c.database}] COLLATE ${DB_COLLATION}; SELECT 1 AS created; END ELSE SELECT 0 AS created;`,
      );
    return r.recordset?.[0]?.created === 1;
  });
}

/** Solo para pruebas: borra una base completa. */
export async function dropDatabase(c: SqlConfig) {
  checkName(c.database);
  await withMaster(c, (pool) =>
    pool.request().batch(
      `IF DB_ID(N'${c.database}') IS NOT NULL BEGIN
         ALTER DATABASE [${c.database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
         DROP DATABASE [${c.database}];
       END`,
    ),
  );
}

function bind(request: sql.Request, params: Params) {
  for (const [name, v] of Object.entries(params)) {
    if (v === undefined) continue; // el procedimiento usará su valor por defecto
    if (v instanceof Uint8Array) request.input(name, sql.VarBinary(sql.MAX), Buffer.from(v.buffer, v.byteOffset, v.byteLength));
    else if (typeof v === 'number') request.input(name, !Number.isInteger(v) ? sql.Float : Math.abs(v) > 2_147_483_647 ? sql.BigInt : sql.Int, v);
    else request.input(name, v !== null && v.length > 4000 ? sql.NVarChar(sql.MAX) : sql.NVarChar(4000), v);
  }
}

function normalizeRow<T>(row: Record<string, unknown>): T {
  for (const key of Object.keys(row)) if (NUMERIC.has(key) && typeof row[key] === 'string') row[key] = Number(row[key]);
  return row as T;
}

export interface AgentSettingsRow {
  kind: AgentKind;
  base_url: string;
  model: string;
  api_key_sealed: string | null;
  api_key_hint: string | null;
  updated_at: number;
}

export interface QaRepoRow {
  group_id: Id;
  id: Id;
  name: string;
  url: string;
  branch: string;
  framework: QaFramework;
  instructions: string;
  created_by: Id | null;
  created_at: number;
  updated_at: number;
}

export const toQaRepo = (r: QaRepoRow): QaRepo => ({
  id: r.id,
  groupId: r.group_id,
  name: r.name,
  url: r.url,
  branch: r.branch,
  framework: r.framework,
  instructions: r.instructions,
  createdBy: r.created_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const toUser = (u: UserRow): User => ({
  id: u.id,
  username: u.username,
  name: u.name,
  isAdmin: u.is_admin === 1,
  active: u.active === 1,
  createdAt: u.created_at,
  lastSeenAt: u.last_seen_at ?? null,
});

/** La propia cuenta: lo que ve cualquiera más lo que solo le importa a su dueño (su idioma). */
export const toSelf = (u: UserRow): User => ({ ...toUser(u), language: isLanguage(u.ui_language) ? u.ui_language : null });

/**
 * Todo el acceso a datos. El código no contiene consultas: solo invoca procedimientos almacenados
 * (`db/programmable`), que a su vez usan las tablas y vistas. Así el login de la aplicación puede
 * tener únicamente permiso EXECUTE.
 *
 * Los espacios de trabajo se guardan en memoria y se escriben en cada cambio; el trabajo sobre un
 * mismo grupo se ejecuta en fila (`withGroup`) para que dos peticiones simultáneas no se pisen.
 */
export class Repo {
  private workspaces = new Map<Id, Workspace>();
  private locks = new Map<Id, Promise<unknown>>();

  private constructor(
    private pool: sql.ConnectionPool,
    private newRequest: () => sql.Request,
  ) {}

  /** Conecta a una base ya preparada (ver `updateSchema` en schema.ts). */
  static async open(config: SqlConfig): Promise<Repo> {
    checkName(config.database);
    const pool = await new sql.ConnectionPool(poolConfig(config, config.database)).connect();
    return new Repo(pool, () => pool.request());
  }

  async close() {
    await this.pool.close();
  }

  /** Ejecuta un procedimiento almacenado y devuelve su primer conjunto de resultados. */
  private async call<T = Record<string, unknown>>(procedure: string, params: Params = {}): Promise<T[]> {
    const request = this.newRequest();
    bind(request, params);
    const result = await request.execute(`dbo.${procedure}`);
    return (result.recordset ?? []).map((r) => normalizeRow<T>(r as Record<string, unknown>));
  }

  /** Ejecuta un procedimiento que devuelve varios conjuntos de resultados. */
  private async callMany(procedure: string, params: Params = {}): Promise<Record<string, unknown>[][]> {
    const request = this.newRequest();
    bind(request, params);
    const result = await request.execute(`dbo.${procedure}`);
    const sets = (result.recordsets ?? []) as unknown as Record<string, unknown>[][];
    return sets.map((rows) => rows.map((r) => normalizeRow<Record<string, unknown>>(r)));
  }

  private async one<T>(procedure: string, params: Params = {}): Promise<T | undefined> {
    return (await this.call<T>(procedure, params))[0];
  }

  /**
   * Ejecuta `fn` en una transacción con un repositorio ligado a ella: o se aplica todo o nada.
   * (Las operaciones de varios pasos de la app ya son transaccionales dentro de su procedimiento.)
   */
  async transaction<T>(fn: (tx: Repo) => Promise<T>): Promise<T> {
    const t = new sql.Transaction(this.pool);
    await t.begin();
    try {
      const result = await fn(new Repo(this.pool, () => new sql.Request(t)));
      await t.commit();
      return result;
    } catch (e) {
      await t.rollback().catch(() => undefined);
      throw e;
    }
  }

  /** Serializa el trabajo sobre un grupo: lee, aplica y guarda sin que otra petición se intercale. */
  withGroup<T>(groupId: Id, fn: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(groupId) ?? Promise.resolve();
    const run = previous.then(fn, fn);
    const tail = run.catch(() => undefined);
    this.locks.set(groupId, tail);
    void tail.then(() => {
      if (this.locks.get(groupId) === tail) this.locks.delete(groupId);
    });
    return run;
  }

  // ── Usuarios ──────────────────────────────────────────────────────────────────
  countUsers = async () => (await this.one<{ n: number }>('usp_user_count'))!.n;
  user = (id: Id) => this.one<UserRow>('usp_user_get', { id });
  userByUsername = (username: string) => this.one<UserRow>('usp_user_get_by_username', { username });
  users = () => this.call<UserRow>('usp_user_list');
  activeAdminIds = async () => (await this.call<{ id: Id }>('usp_user_active_admin_ids')).map((r) => r.id);

  async insertUser(u: { id: Id; username: string; name: string; passwordHash: string; isAdmin: boolean; now: number; active?: boolean; views?: string }) {
    await this.call('usp_user_insert', {
      id: u.id,
      username: u.username,
      name: u.name,
      password_hash: u.passwordHash,
      is_admin: u.isAdmin ? 1 : 0,
      created_at: u.now,
      active: u.active === undefined ? undefined : u.active ? 1 : 0,
      views: u.views,
    });
  }

  async updateUser(id: Id, f: { name?: string; passwordHash?: string; isAdmin?: boolean; active?: boolean; language?: Language }) {
    await this.call('usp_user_update', {
      id,
      name: f.name,
      password_hash: f.passwordHash,
      is_admin: f.isAdmin === undefined ? undefined : f.isAdmin ? 1 : 0,
      active: f.active === undefined ? undefined : f.active ? 1 : 0,
      ui_language: f.language,
    });
  }

  async views(id: Id): Promise<SavedView[]> {
    return JSON.parse((await this.user(id))?.views ?? '[]') as SavedView[];
  }

  setViews = (id: Id, views: SavedView[]) => this.call('usp_user_set_views', { id, views: JSON.stringify(views) });

  // ── Grupos y pertenencias ─────────────────────────────────────────────────────
  groups = () => this.call<GroupRow>('usp_group_list');
  group = (id: Id) => this.one<GroupRow>('usp_group_get', { id });
  groupIdsOf = async (userId: Id) => (await this.call<{ group_id: Id }>('usp_membership_group_ids', { user_id: userId })).map((r) => r.group_id);
  members = async (groupId: Id) => (await this.call<{ user_id: Id }>('usp_membership_active_members', { group_id: groupId })).map((r) => r.user_id);

  /** Crea el grupo y guarda su espacio de trabajo inicial (o el importado, si llega como JSON). */
  async insertGroup(g: { id: Id; name: string; color: string; workspace: Workspace | string; now: number }) {
    const ws = typeof g.workspace === 'string' ? normalizeWorkspace(JSON.parse(g.workspace) as Workspace, randomUUID) : g.workspace;
    await this.insertGroupRow(g);
    await this.saveWorkspace(g.id, ws, null);
  }

  /** Solo la fila del grupo (importaciones: el contenido se guarda cuando ya existen sus imágenes). */
  async insertGroupRow(g: { id: Id; name: string; color: string; now: number }) {
    await this.call('usp_group_insert', { id: g.id, name: g.name, color: g.color, created_at: g.now });
    this.workspaces.delete(g.id);
  }

  updateGroup = (id: Id, f: { name?: string; color?: string }) => this.call('usp_group_update', { id, name: f.name, color: f.color });
  setGroupKey = (id: Id, key: string) => this.call('usp_group_set_key', { id, group_key: key });
  groupByKey = (key: string) => this.one<GroupRow>('usp_group_get_by_key', { group_key: key });

  async deleteGroup(id: Id) {
    await this.call('usp_group_delete', { id });
    this.workspaces.delete(id);
  }

  setMemberships = (userId: Id, groupIds: Id[]) => this.call('usp_membership_set', { user_id: userId, group_ids: JSON.stringify([...new Set(groupIds)]) });
  addMembership = (userId: Id, groupId: Id) => this.call('usp_membership_add', { user_id: userId, group_id: groupId });

  /** Espacio de trabajo vivo del grupo, montado desde las tablas relacionales (con caché en memoria). */
  async workspace(groupId: Id): Promise<Workspace> {
    const cached = this.workspaces.get(groupId);
    if (cached) return cached;
    const sets = await this.callMany('usp_workspace_get', { group_id: groupId });
    if (!sets[0]?.length) throw new Error(`Unknown group ${groupId}`);
    // Otra petición pudo cargarlo mientras esperábamos: gana la copia que ya está en memoria.
    const ws = this.workspaces.get(groupId) ?? normalizeWorkspace(workspaceFromRows(sets), randomUUID);
    this.workspaces.set(groupId, ws);
    return ws;
  }

  /**
   * Guarda los cambios en las tablas, en una transacción. Solo envía los proyectos que cambiaron
   * respecto de la copia en memoria. `actorId` queda como autor de los borrados lógicos.
   * Si falla, se descarta la caché: la próxima lectura vuelve a la base, que no cambió.
   */
  async saveWorkspace(groupId: Id, ws: Workspace, actorId: Id | null = null) {
    const payload = workspacePayload(this.workspaces.get(groupId), ws);
    try {
      await this.call('usp_workspace_save', { group_id: groupId, data: JSON.stringify(payload), actor_id: actorId, now: Date.now() });
      this.workspaces.set(groupId, ws);
    } catch (e) {
      this.workspaces.delete(groupId);
      throw e;
    }
  }

  /** Proyectos eliminados (borrado lógico) de un grupo, con quién los creó y quién los eliminó. */
  deletedProjects = (groupId: Id) =>
    this.call<{
      id: Id;
      name: string;
      created_by: Id | null;
      created_by_name: string | null;
      created_at: number;
      deleted_at: number;
      deleted_by: Id | null;
      deleted_by_name: string | null;
      issue_count: number;
    }>('usp_project_deleted_list', { group_id: groupId });

  // ── Sesiones ──────────────────────────────────────────────────────────────────
  insertSession = (tokenHash: string, userId: Id, expiresAt: number) =>
    this.call('usp_session_insert', { token_hash: tokenHash, user_id: userId, expires_at: expiresAt });
  sessionUser = (tokenHash: string, now: number) => this.one<UserRow>('usp_session_user', { token_hash: tokenHash, now });
  deleteSession = (tokenHash: string) => this.call('usp_session_delete', { token_hash: tokenHash });
  deleteSessionsOf = (userId: Id) => this.call('usp_session_delete_user', { user_id: userId });
  /** Cierra las demás sesiones de un usuario (p. ej. tras cambiar su contraseña) y conserva la actual. */
  deleteOtherSessionsOf = (userId: Id, keepTokenHash: string) => this.call('usp_session_delete_user', { user_id: userId, keep_token_hash: keepTokenHash });
  sessionCount = async (userId: Id) => (await this.one<{ n: number }>('usp_session_count', { user_id: userId }))!.n;

  /**
   * Mantenimiento periódico: sesiones caducadas, notificaciones leídas con más de
   * `readNotificationDays` días y, como mucho, `maxNotificationsPerUser` por persona.
   */
  async purge(now: number, o: { readNotificationDays?: number; maxNotificationsPerUser?: number } = {}) {
    const r = await this.one<{ sessions: number; notifications: number }>('usp_maintenance_purge', {
      now,
      read_days: o.readNotificationDays,
      max_per_user: o.maxNotificationsPerUser,
    });
    return { sessions: r?.sessions ?? 0, notifications: r?.notifications ?? 0 };
  }

  /** Images of a group that nothing references any more (pasted and then removed, failed uploads…). */
  async deleteImagesExcept(groupId: Id, isReferenced: (id: Id) => boolean, olderThan: number): Promise<number> {
    const rows = await this.call<{ id: Id }>('usp_image_list_old', { group_id: groupId, older_than: olderThan });
    const orphans = rows.map((r) => r.id).filter((id) => !isReferenced(id));
    if (!orphans.length) return 0;
    return (await this.one<{ deleted: number }>('usp_image_delete_many', { ids: JSON.stringify(orphans) }))?.deleted ?? 0;
  }

  // ── Imágenes ──────────────────────────────────────────────────────────────────
  insertImage = (i: { id: Id; groupId: Id; name: string; type: string; data: Uint8Array; createdBy: Id; now: number }) =>
    this.call('usp_image_insert', {
      id: i.id,
      group_id: i.groupId,
      name: i.name,
      type: i.type,
      data: i.data,
      created_by: i.createdBy,
      created_at: i.now,
    });

  image = (id: Id) => this.one<ImageRow>('usp_image_get', { id });

  // ── Adjuntos (archivos que no son imágenes) ───────────────────────────────────
  insertAttachment = (a: { id: Id; groupId: Id; name: string; type: string; data: Uint8Array; createdBy: Id; now: number }) =>
    this.call('usp_attachment_insert', {
      id: a.id,
      group_id: a.groupId,
      name: a.name,
      type: a.type,
      size: a.data.byteLength,
      data: a.data,
      created_by: a.createdBy,
      created_at: a.now,
    });
  attachment = (id: Id) => this.one<AttachmentRow>('usp_attachment_get', { id });
  attachmentInfo = (id: Id) => this.one<AttachmentRow>('usp_attachment_info', { id });

  async deleteAttachmentsExcept(groupId: Id, isReferenced: (id: Id) => boolean, olderThan: number): Promise<number> {
    const rows = await this.call<{ id: Id }>('usp_attachment_list_old', { group_id: groupId, older_than: olderThan });
    const orphans = rows.map((r) => r.id).filter((id) => !isReferenced(id));
    if (!orphans.length) return 0;
    return (await this.one<{ deleted: number }>('usp_attachment_delete_many', { ids: JSON.stringify(orphans) }))?.deleted ?? 0;
  }
  imageGroup = async (id: Id) => (await this.one<{ group_id: Id }>('usp_image_group', { id }))?.group_id;

  // ── Agente de IA ──────────────────────────────────────────────────────────────
  /** La configuración, con la clave de API tal como está guardada (cifrada). */
  agentSettings = () => this.one<AgentSettingsRow>('usp_agent_settings_get');
  saveAgentSettings = (s: AgentSettingsRow) => this.call('usp_agent_settings_save', { ...s });
  deleteAgentSettings = () => this.call('usp_agent_settings_delete');

  // ── Automatización QA ─────────────────────────────────────────────────────────
  qaRepos = (groupIds: Id[]) => this.call<QaRepoRow>('usp_qa_repo_list', { group_ids: JSON.stringify(groupIds) });
  qaRepo = (id: Id) => this.one<QaRepoRow>('usp_qa_repo_get', { id });
  insertQaRepo = (r: { groupId: Id; id: Id; input: QaRepoInput; createdBy: Id; now: number }) =>
    this.call('usp_qa_repo_insert', { group_id: r.groupId, id: r.id, ...r.input, created_by: r.createdBy, now: r.now });
  updateQaRepo = (id: Id, input: QaRepoInput, now: number) => this.call('usp_qa_repo_update', { id, ...input, now });
  deleteQaRepo = (id: Id) => this.call('usp_qa_repo_delete', { id });

  // ── Notificaciones ────────────────────────────────────────────────────────────
  insertNotification = (n: {
    id: Id;
    userId: Id;
    groupId: Id;
    projectId: Id | null;
    kind: NotificationKind;
    /** Los avisos nuevos llevan `message`; `text` solo los que ya llegan redactados (importados). */
    message?: NotificationMessage | null;
    text?: string | null;
    actorName: string | null;
    now: number;
    readAt?: number | null;
  }) =>
    this.call('usp_notification_insert', {
      id: n.id,
      user_id: n.userId,
      group_id: n.groupId,
      project_id: n.projectId,
      kind: n.kind,
      text: n.text ?? null,
      message: n.message ? JSON.stringify(n.message) : null,
      actor_name: n.actorName,
      created_at: n.now,
      read_at: n.readAt ?? null,
    });

  async notifications(userId: Id, limit: number): Promise<Notification[]> {
    const rows = await this.call<{
      id: Id;
      group_id: Id;
      project_id: Id | null;
      kind: NotificationKind;
      text: string | null;
      message: string | null;
      actor_name: string | null;
      created_at: number;
      read_at: number | null;
    }>('usp_notification_list', { user_id: userId, limit });
    return rows.map((n) => ({
      id: n.id,
      groupId: n.group_id,
      projectId: n.project_id,
      kind: n.kind,
      message: parseNotificationMessage(n.message),
      text: n.text,
      actorName: n.actor_name,
      createdAt: n.created_at,
      readAt: n.read_at,
    }));
  }

  markRead = (userId: Id, ids: Id[] | null, now: number) =>
    this.call('usp_notification_mark_read', { user_id: userId, ids: ids === null ? null : JSON.stringify(ids), now });

  // ── Auditoría ─────────────────────────────────────────────────────────────────
  insertAudit = (id: Id, at: number, actorName: string | null, action: string, detail: string, actorId: Id | null = null) =>
    this.call('usp_audit_insert', { id, at, actor_id: actorId, actor_name: actorName, action, detail });

  async audit(limit: number): Promise<AuditEntry[]> {
    const rows = await this.call<{ id: Id; at: number; actor_name: string | null; action: string; detail: string }>('usp_audit_list', { limit });
    return rows.map((a) => ({ id: a.id, at: a.at, actorName: a.actor_name, action: a.action, detail: a.detail }));
  }

  /** Filas por tabla (verificación de migraciones de datos). */
  async tableCounts(): Promise<Record<string, number>> {
    return Object.fromEntries((await this.call<{ name: string; n: number }>('usp_table_counts')).map((r) => [r.name, r.n]));
  }
}
