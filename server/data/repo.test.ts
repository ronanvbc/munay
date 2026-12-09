import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkspace } from '../../shared/logic';
import type { Project, Workspace } from '../../shared/types';
import { dropDatabase, parseServer, Repo } from './repo';
import { readScripts, schemaStatus, splitBatches, updateSchema, type ScriptFile } from './schema';
import { testDbConfig } from './testDb';

const DAY = 86_400_000;
const dbConfig = testDbConfig();

describe('parseServer', () => {
  it('separa equipo, instancia y puerto', () => {
    expect(parseServer('KAEDE\\SQLEXPRESS')).toEqual({ server: 'KAEDE', instanceName: 'SQLEXPRESS', port: undefined });
    expect(parseServer('10.0.0.5,1433')).toEqual({ server: '10.0.0.5', instanceName: undefined, port: 1433 });
    expect(parseServer('localhost')).toEqual({ server: 'localhost', instanceName: undefined, port: undefined });
  });
});

describe('scripts de base de datos', () => {
  it('divide por GO como SSMS', () => {
    expect(splitBatches('SELECT 1\nGO\nSELECT 2\r\ngo\n')).toEqual(['SELECT 1', 'SELECT 2']);
  });

  it('las versionadas van primero y en orden; las repetibles después', () => {
    const scripts = readScripts();
    expect(scripts.filter((s) => s.kind === 'versioned').map((s) => s.key)).toEqual([
      'V001',
      'V002',
      'V003',
      'V004',
      'V005',
      'V006',
      'V007',
      'V008',
      'V009',
      'V010',
      'V011',
    ]);
    expect(scripts.filter((s) => s.kind === 'repeatable').map((s) => s.file)).toEqual([
      'programmable/10_vistas.sql',
      'programmable/20_usuarios.sql',
      'programmable/30_grupos.sql',
      'programmable/40_actividad.sql',
      'programmable/50_adjuntos.sql',
      'programmable/60_espacio_trabajo.sql',
      'programmable/70_agente.sql',
      'programmable/80_automatizacion_qa.sql',
    ]);
  });
});

describe.skipIf(!dbConfig)('repositorio sobre SQL Server', () => {
  let repo: Repo;
  beforeAll(async () => {
    const report = await updateSchema(dbConfig!);
    expect(report.databaseCreated).toBe(true);
    repo = await Repo.open(dbConfig!);
  });
  afterAll(async () => {
    await repo?.close();
    await dropDatabase(dbConfig!);
  });

  it('schema:update es idempotente: la segunda vez no hay nada pendiente', async () => {
    expect((await updateSchema(dbConfig!)).applied).toEqual([]);
    expect((await schemaStatus(dbConfig!)).pending).toEqual([]);
  });

  it('una migración nueva se aplica una vez; un procedimiento cambiado se reaplica', async () => {
    const base = readScripts();
    const extra: ScriptFile = {
      kind: 'versioned',
      key: 'V999',
      file: 'migrations/V999__prueba.sql',
      description: 'prueba',
      checksum: 'a'.repeat(64),
      batches: ["IF OBJECT_ID(N'dbo.tmp_prueba', N'U') IS NULL CREATE TABLE dbo.tmp_prueba (id INT)"],
    };
    const changedProc = base.map((s) => (s.key === 'R:20_usuarios.sql' ? { ...s, checksum: 'b'.repeat(64) } : s));
    const report = await updateSchema(dbConfig!, { scripts: [...changedProc, extra] });
    expect(report.applied).toEqual(['programmable/20_usuarios.sql', 'migrations/V999__prueba.sql']);
    // Editar una versionada ya aplicada se detecta y detiene la actualización.
    await expect(updateSchema(dbConfig!, { scripts: [...changedProc, { ...extra, checksum: 'c'.repeat(64) }] })).rejects.toThrow(/modificadas/);
  });

  it('nombres de usuario sin distinguir mayúsculas y fechas como número', async () => {
    await repo.insertUser({ id: 'u-ana', username: 'Ana', name: 'Ana', passwordHash: 'x', isAdmin: true, now: 1_700_000_000_000 });
    const row = await repo.userByUsername('ana');
    expect(row?.id).toBe('u-ana');
    expect(row?.created_at).toBe(1_700_000_000_000);
    await expect(repo.insertUser({ id: 'u-ana2', username: 'ANA', name: 'Otra', passwordHash: 'x', isAdmin: false, now: 0 })).rejects.toThrow();
  });

  it('guarda espacios de trabajo grandes e imágenes binarias sin pérdida', async () => {
    const ws = createWorkspace({ id: randomUUID });
    await repo.insertGroup({ id: 'g1', name: 'G', color: '#000000', workspace: ws, now: 0 });
    const bytes = new Uint8Array(256).map((_, i) => i);
    await repo.insertImage({ id: 'adjunta-2', groupId: 'g1', name: 'a', type: 'image/png', data: bytes, createdBy: 'u-ana', now: 0 });
    expect(Buffer.from((await repo.image('adjunta-2'))!.data).equals(Buffer.from(bytes))).toBe(true);
    const project: Project = {
      id: 'p1',
      name: 'Legado',
      stateId: ws.states[0].id,
      description: `${'ñ'.repeat(50_000)} ![](img:legacy_01)`,
      imageIds: ['adjunta-2'],
      assigneeId: null,
      priority: 'media',
      labelIds: [],
      activities: [],
      issues: [],
      sections: [],
      comments: [],
      createdBy: 'u-ana',
      createdAt: 0,
      updatedAt: 0,
    };
    await repo.saveWorkspace('g1', { ...ws, projects: [project] }, 'u-ana');

    const reopened = await Repo.open(dbConfig!);
    try {
      const p = (await reopened.workspace('g1')).projects[0];
      expect(p.description.length).toBe(50_000 + ' ![](img:legacy_01)'.length);
      expect(p.imageIds).toEqual(['adjunta-2']);
    } finally {
      await reopened.close();
    }
  });

  it('borra solo imágenes huérfanas antiguas, sea cual sea el formato del id', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    for (const id of ['legacy_01', 'huerfana-3'])
      await repo.insertImage({ id, groupId: 'g1', name: id, type: 'image/png', data: png, createdBy: 'u-ana', now: 0 });
    await repo.insertImage({ id: 'reciente-4', groupId: 'g1', name: 'r', type: 'image/png', data: png, createdBy: 'u-ana', now: 10 * DAY });
    const json = JSON.stringify(await repo.workspace('g1'));
    expect(await repo.deleteImagesExcept('g1', (id) => json.includes(id), 5 * DAY)).toBe(1);
    expect(await repo.image('legacy_01')).toBeDefined();
    expect(await repo.image('adjunta-2')).toBeDefined();
    expect(await repo.image('huerfana-3')).toBeUndefined();
    expect(await repo.image('reciente-4')).toBeDefined();
  });

  it('purge quita sesiones caducadas y notificaciones leídas viejas o sobrantes', async () => {
    const now = 400 * DAY;
    for (const id of ['u1', 'u2']) await repo.insertUser({ id, username: id, name: id, passwordHash: 'x', isAdmin: false, now: 0 });
    await repo.insertGroup({ id: 'g', name: 'G2', color: '#000000', workspace: createWorkspace({ id: randomUUID }), now: 0 });
    await repo.insertSession('vieja', 'u1', now - 1);
    await repo.insertSession('viva', 'u1', now + DAY);
    const base = { groupId: 'g', projectId: null, kind: 'mencion' as const, text: 't', actorName: 'a' };
    await repo.insertNotification({ ...base, id: 'leida-vieja', userId: 'u1', now: now - 200 * DAY });
    await repo.markRead('u1', ['leida-vieja'], now - 200 * DAY);
    for (let i = 0; i < 5; i++) await repo.insertNotification({ ...base, id: `n${i}`, userId: 'u2', now: now - i });

    const result = await repo.purge(now, { maxNotificationsPerUser: 3 });
    expect(result.sessions).toBe(1);
    expect(await repo.sessionCount('u1')).toBe(1);
    expect(await repo.notifications('u1', 10)).toHaveLength(0);
    expect((await repo.notifications('u2', 10)).map((n) => n.id)).toEqual(['n0', 'n1', 'n2']);
  });

  it('avisos: los nuevos guardan qué pasó (para traducirlo) y los antiguos conservan su texto', async () => {
    const base = { groupId: 'g', projectId: null, kind: 'asignacion' as const, actorName: 'Ana', now: 500 * DAY };
    await repo.insertNotification({ ...base, id: 'nuevo', userId: 'u1', message: { code: 'projectAssigned', who: 'Ana', project: 'Web' } });
    await repo.insertNotification({ ...base, id: 'antiguo', userId: 'u1', text: 'Ana te asignó el proyecto «Web»', now: base.now - 1 });
    const [nuevo, antiguo] = await repo.notifications('u1', 10);
    expect(nuevo).toMatchObject({ id: 'nuevo', text: null, message: { code: 'projectAssigned', who: 'Ana', project: 'Web' } });
    expect(antiguo).toMatchObject({ id: 'antiguo', text: 'Ana te asignó el proyecto «Web»', message: null });
    // Un aviso sin nada que mostrar no se puede guardar.
    await expect(repo.insertNotification({ ...base, id: 'vacio', userId: 'u1' })).rejects.toThrow(/ck_notifications_content/);
  });

  it('withGroup ejecuta en fila el trabajo de un mismo grupo', async () => {
    const order: string[] = [];
    const slow = (tag: string, ms: number) =>
      repo.withGroup('g1', async () => {
        order.push(`${tag}+`);
        await new Promise((r) => setTimeout(r, ms));
        order.push(`${tag}-`);
      });
    await Promise.all([slow('a', 30), slow('b', 1)]);
    expect(order).toEqual(['a+', 'a-', 'b+', 'b-']);
  });

  it('modelo relacional: todo el contenido vuelve igual tras guardar y reabrir', async () => {
    const ws = createWorkspace({ id: randomUUID });
    await repo.insertGroup({ id: 'g3', name: 'Completo', color: '#000000', workspace: ws, now: 0 });
    await repo.insertImage({ id: 'img-a', groupId: 'g3', name: 'a', type: 'image/png', data: new Uint8Array([1]), createdBy: 'u-ana', now: 0 });
    const [label] = ws.labels;
    const full: Workspace = {
      ...ws,
      issueCounter: 2,
      templates: ws.templates.map((t, i) => (i === 0 ? { ...t, labelIds: [label.id] } : t)),
      projects: [
        {
          id: 'p-full',
          name: 'Todo',
          stateId: ws.states[1].id,
          description: 'desc',
          imageIds: ['img-a'],
          assigneeId: 'u1',
          priority: 'alta',
          labelIds: [label.id],
          startDate: '2026-11-01',
          targetDate: '2026-12-15',
          memberIds: ['u2'],
          createdBy: 'u-ana',
          createdAt: 5,
          updatedAt: 6,
          activities: [{ id: 'a1', title: 'Act', done: true, dueDate: '2026-12-31', notes: 'n', assigneeId: 'u2', imageIds: ['img-a'], createdAt: 7 }],
          issues: [
            {
              id: 'i1',
              number: 1,
              title: 'Uno',
              description: 'd',
              status: 'en_progreso',
              priority: 'urgente',
              assigneeId: 'u1',
              labelIds: [label.id],
              imageIds: ['img-a'],
              createdBy: 'u1',
              createdAt: 8,
              externalId: 'ABC-1',
            },
            {
              id: 'i2',
              number: 2,
              title: 'Dos',
              description: '',
              status: 'abierto',
              priority: 'ninguna',
              assigneeId: null,
              labelIds: [],
              imageIds: [],
              createdBy: null,
              createdAt: 9,
            },
          ],
          sections: [{ id: 's1', label: 'Notas', color: '#ff0000', content: 'c', imageIds: ['img-a'] }],
          comments: [
            {
              id: 'c1',
              issueId: 'i1',
              authorId: 'u1',
              authorName: 'u1',
              body: 'hola @u2',
              mentions: ['u2'],
              reactions: { '👍': ['u1', 'u2'], '🎉': ['u2'] },
              createdAt: 10,
            },
          ],
        },
      ],
      history: [{ id: 'h1', at: 11, projectId: 'p-full', projectName: 'Todo', actorId: 'u-ana', actorName: 'Ana', action: 'Proyecto creado', detail: '' }],
    };
    await repo.saveWorkspace('g3', full, 'u-ana');
    const reopened = await Repo.open(dbConfig!);
    try {
      expect(JSON.parse(JSON.stringify(await reopened.workspace('g3')))).toEqual(JSON.parse(JSON.stringify(full)));
    } finally {
      await reopened.close();
    }
  });

  it('borrado lógico: el proyecto eliminado deja de verse pero queda quién y cuándo, y sus imágenes no se purgan', async () => {
    const ws = await repo.workspace('g3');
    await repo.saveWorkspace('g3', { ...ws, projects: [] }, 'u2');
    expect((await repo.workspace('g3')).projects).toEqual([]);
    const [deleted] = await repo.deletedProjects('g3');
    expect(deleted).toMatchObject({
      id: 'p-full',
      name: 'Todo',
      created_by: 'u-ana',
      created_by_name: 'Ana',
      deleted_by: 'u2',
      deleted_by_name: 'u2',
      issue_count: 2,
    });
    // La imagen solo la usa el proyecto eliminado: el mantenimiento no puede borrarla.
    expect(await repo.deleteImagesExcept('g3', () => false, Number.MAX_SAFE_INTEGER)).toBe(0);
    expect(await repo.image('img-a')).toBeDefined();
  });

  it('las claves foráneas rechazan referencias a filas que no existen', async () => {
    const base = { id: randomUUID(), groupId: 'g3', projectId: null, kind: 'mencion' as const, text: 't', actorName: null, now: 1 };
    await expect(repo.insertNotification({ ...base, userId: 'nadie' })).rejects.toThrow(/FOREIGN KEY/);
    await expect(repo.insertNotification({ ...base, userId: 'u1', groupId: 'no-existe' })).rejects.toThrow(/FOREIGN KEY/);
    await expect(repo.insertSession('t-x', 'nadie', 1)).rejects.toThrow(/FOREIGN KEY/);
    await expect(
      repo.insertImage({ id: 'x', groupId: 'no-existe', name: 'x', type: 'image/png', data: new Uint8Array([1]), createdBy: 'u1', now: 0 }),
    ).rejects.toThrow(/FOREIGN KEY/);
  });

  it('eliminar un grupo borra todo su contenido relacional en orden', async () => {
    await repo.deleteGroup('g3');
    const counts = await repo.tableCounts();
    expect(await repo.group('g3')).toBeUndefined();
    expect(counts.projects_deleted).toBe(0);
  });
});
