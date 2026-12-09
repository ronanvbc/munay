import { createHash, randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { canManageQaRepo, checkQaRepoInput, QA_PROBLEM_CODE, type QaRepoInput } from '../../../shared/qa';
import { QA_AGENT_PROTOCOL, type QaAgentDownloadInfo } from '../../../shared/qaAgent';
import type { Id } from '../../../shared/types';
import { toQaRepo, type QaRepoRow, type UserRow } from '../../data/repo';
import { HttpError } from '../../http/errors';
import { HANDLED, readJson, type RouteDef } from '../../http/request';
import type { AppContext } from '../context';

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Lo que llega del formulario, comprobado con la misma regla que usa la web (shared/qa.ts). */
function parseInput(body: unknown): QaRepoInput {
  const result = checkQaRepoInput(body);
  if (!result.ok) throw new HttpError(400, 'Datos del repositorio no válidos.', QA_PROBLEM_CODE[result.problem]);
  return result.value;
}

/**
 * Automatización QA: repositorios de pruebas registrados en un grupo. Los ve quien ve el grupo;
 * los registra cualquiera de él; los cambia o quita quien los registró o un administrador.
 * El servidor nunca clona ni ejecuta nada: solo guarda dónde está el repositorio y cómo prepararlo.
 */
export function qaRoutes({ opts, repo, hub, audit, visibleGroupIds, requireGroup, people }: AppContext): RouteDef[] {
  /** El agente que se ofrece y su huella, recalculada solo si el archivo cambia (al compilar de nuevo). */
  let agentCache: { key: string; data: Buffer; sha256: string } | null = null;
  const agentFile = async () => {
    if (!opts.qaAgentFile) return null;
    const info = await stat(opts.qaAgentFile).catch(() => null);
    if (!info?.isFile()) return null;
    const key = `${info.mtimeMs}:${info.size}`;
    if (agentCache?.key !== key) {
      const data = await readFile(opts.qaAgentFile);
      agentCache = { key, data, sha256: createHash('sha256').update(data).digest('hex') };
    }
    return agentCache;
  };

  /** Un repositorio de un grupo que no ves se informa como inexistente (404), igual que los grupos. */
  const load = async (u: UserRow, id: string): Promise<QaRepoRow> => {
    const row = ID.test(id) ? await repo.qaRepo(id) : undefined;
    if (!row || !(await visibleGroupIds(u)).includes(row.group_id)) throw new HttpError(404, 'Repositorio no encontrado.', 'qa.notFound');
    return row;
  };
  const requireManage = (u: UserRow, row: QaRepoRow) => {
    if (!canManageQaRepo({ createdBy: row.created_by }, { id: u.id, isAdmin: u.is_admin === 1 }))
      throw new HttpError(403, 'Solo quien lo registró o un administrador puede cambiarlo.', 'qa.notAllowed');
  };
  /** Avisa en vivo a quien ve el grupo (miembros y administradores); devuelve la secuencia del aviso. */
  const notify = async (groupId: Id) => hub.send(await people(groupId), 'qa');
  const groupName = async (groupId: Id) => (await repo.group(groupId))?.name ?? groupId;

  return [
    [
      'GET',
      '/api/qa/agent/info',
      'user',
      async (): Promise<QaAgentDownloadInfo> => {
        const file = await agentFile();
        return { available: file !== null, sha256: file?.sha256 ?? null, protocol: QA_AGENT_PROTOCOL };
      },
    ],

    [
      'GET',
      '/api/qa/agent/download',
      'user',
      async (r) => {
        const file = await agentFile();
        if (!file) throw new HttpError(404, 'El agente no está compilado en este servidor (npm run build:agent).', 'qa.agentMissing');
        r.res.writeHead(200, {
          'Content-Type': 'text/javascript; charset=utf-8',
          'Content-Disposition': 'attachment; filename="munay-qa.mjs"',
          'Content-Length': String(file.data.length),
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        r.res.end(file.data);
        return HANDLED;
      },
    ],

    ['GET', '/api/qa/repos', 'user', async (r) => ({ repos: (await repo.qaRepos(await visibleGroupIds(r.user!))).map(toQaRepo) })],

    [
      'POST',
      '/api/qa/repos',
      'user',
      async (r) => {
        const body = await readJson(r);
        const groupId = typeof body.groupId === 'string' && ID.test(body.groupId) ? body.groupId : '';
        await requireGroup(r.user!, groupId);
        const input = parseInput(body);
        const id = randomUUID();
        await repo.insertQaRepo({ groupId, id, input, createdBy: r.user!.id, now: Date.now() });
        await audit(r.user, 'Repositorio de automatización registrado', `«${input.name}» (${input.framework}) en «${await groupName(groupId)}»`);
        const seq = await notify(groupId);
        return { repo: toQaRepo((await repo.qaRepo(id))!), seq };
      },
    ],

    [
      'PATCH',
      '/api/qa/repos/:id',
      'user',
      async (r) => {
        const row = await load(r.user!, r.params.id);
        requireManage(r.user!, row);
        const input = parseInput(await readJson(r));
        await repo.updateQaRepo(row.id, input, Date.now());
        await audit(r.user, 'Repositorio de automatización cambiado', `«${input.name}» en «${await groupName(row.group_id)}»`);
        const seq = await notify(row.group_id);
        return { repo: toQaRepo((await repo.qaRepo(row.id))!), seq };
      },
    ],

    [
      'DELETE',
      '/api/qa/repos/:id',
      'user',
      async (r) => {
        const row = await load(r.user!, r.params.id);
        requireManage(r.user!, row);
        await repo.deleteQaRepo(row.id);
        await audit(r.user, 'Repositorio de automatización quitado', `«${row.name}» de «${await groupName(row.group_id)}»`);
        const seq = await notify(row.group_id);
        return { ok: true, seq };
      },
    ],
  ];
}
