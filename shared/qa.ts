import type { Id } from './types';

/**
 * Automatización QA: repositorios de pruebas automatizadas registrados en un grupo.
 *
 * Munay no clona ni ejecuta nada en el servidor: guarda dónde está el repositorio y cómo
 * prepararlo. Cada persona lo clona en su equipo y (fase 2) conecta su copia local con un agente
 * que solo escucha en su propio PC.
 */

/** Frameworks que se pueden elegir, en el orden del formulario. */
export const QA_FRAMEWORKS = ['karate', 'playwright'] as const;
export type QaFramework = (typeof QA_FRAMEWORKS)[number];

/** Los que ya funcionan. El resto aparece «En construcción» y ni la web ni el servidor lo aceptan. */
const QA_FRAMEWORKS_READY: readonly QaFramework[] = ['karate'];
export const isQaFrameworkReady = (f: QaFramework) => QA_FRAMEWORKS_READY.includes(f);

export const QA_LIMITS = { name: 120, url: 500, branch: 200, instructions: 20_000 } as const;

/** Rama que propone el formulario. */
export const QA_DEFAULT_BRANCH = 'main';

export interface QaRepo {
  id: Id;
  groupId: Id;
  name: string;
  /** Dirección para clonarlo: https://…, ssh://… o git@servidor:ruta. */
  url: string;
  branch: string;
  framework: QaFramework;
  /** Cómo prepararlo en local (Markdown): requisitos, archivos de configuración… */
  instructions: string;
  createdBy: Id | null;
  createdAt: number;
  updatedAt: number;
}

export type QaRepoInput = Pick<QaRepo, 'name' | 'url' | 'branch' | 'framework' | 'instructions'>;

/** Qué campo está mal. Cada problema tiene su código de error (`QA_PROBLEM_CODE`). */
export type QaInputProblem = 'name' | 'url' | 'branch' | 'framework' | 'frameworkNotReady' | 'instructions';

export const QA_PROBLEM_CODE = {
  name: 'qa.invalidName',
  url: 'qa.invalidUrl',
  branch: 'qa.invalidBranch',
  framework: 'qa.invalidFramework',
  frameworkNotReady: 'qa.frameworkNotReady',
  instructions: 'qa.invalidInstructions',
} as const satisfies Record<QaInputProblem, string>;

/** Caracteres de una ruta de repositorio (`/equipo/pruebas-api.git`), sin `@` ni símbolos de consola. */
const PATH = '/[A-Za-z0-9._~%+=/-]*[A-Za-z0-9_~%+=-]';
const HOST = String.raw`[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?(?::\d{1,5})?`;
/** https://github.com/equipo/pruebas-api(.git) — sin usuario ni contraseña delante del servidor. */
const HTTP_URL = new RegExp(`^https?://${HOST}${PATH}$`);
/** ssh://git@servidor:2222/equipo/pruebas-api.git */
const SSH_URL = new RegExp(`^ssh://(?:[A-Za-z0-9._-]+@)?${HOST}${PATH}$`);
/** `git@github.com:equipo/pruebas.git` (forma corta de SSH). */
const SCP_LIKE = /^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:[A-Za-z0-9._~/-]*[A-Za-z0-9_~-]$/;

/**
 * Dirección válida para clonar: https:// o http:// con ruta, ssh://, o la forma corta de SSH. Sin
 * espacios, comillas, `;`, `&`, `$`, `?`, `#`…: así el comando «git clone» que ofrece la web se puede
 * pegar en cualquier consola. Se rechaza una dirección http(s) con usuario o contraseña dentro
 * (`https://token@github.com/…`): Munay no debe guardar credenciales, y las vería todo el grupo.
 */
export function qaUrlOk(raw: string): boolean {
  const url = raw.trim();
  if (!url || url.length > QA_LIMITS.url) return false;
  return HTTP_URL.test(url) || SSH_URL.test(url) || SCP_LIKE.test(url);
}

/** Rama válida para git y segura en una consola: sin espacios ni símbolos, sin «..» ni empezar por «-». */
export function qaBranchOk(raw: string): boolean {
  const b = raw.trim();
  return (
    b.length > 0 &&
    b.length <= QA_LIMITS.branch &&
    /^[A-Za-z0-9._/-]+$/.test(b) &&
    !b.startsWith('-') &&
    !b.startsWith('/') &&
    !b.endsWith('/') &&
    !b.endsWith('.') &&
    !b.endsWith('.lock') &&
    !b.includes('..') &&
    !b.includes('//')
  );
}

/**
 * Comprueba lo que llega del formulario (o de la API) y lo devuelve limpio, o el primer problema.
 * La web la usa antes de enviar y el servidor otra vez al recibir: una sola regla.
 */
export function checkQaRepoInput(raw: unknown): { ok: true; value: QaRepoInput } | { ok: false; problem: QaInputProblem } {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  if (!name || name.length > QA_LIMITS.name || /\p{Cc}/u.test(name)) return { ok: false, problem: 'name' };
  const url = typeof r.url === 'string' ? r.url.trim() : '';
  if (!qaUrlOk(url)) return { ok: false, problem: 'url' };
  const branch = typeof r.branch === 'string' ? r.branch.trim() : '';
  if (!qaBranchOk(branch)) return { ok: false, problem: 'branch' };
  if (!(QA_FRAMEWORKS as readonly unknown[]).includes(r.framework)) return { ok: false, problem: 'framework' };
  const framework = r.framework as QaFramework;
  if (!isQaFrameworkReady(framework)) return { ok: false, problem: 'frameworkNotReady' };
  const instructions = r.instructions === undefined ? '' : typeof r.instructions === 'string' ? r.instructions.trim() : null;
  if (instructions === null || instructions.length > QA_LIMITS.instructions) return { ok: false, problem: 'instructions' };
  return { ok: true, value: { name, url, branch, framework, instructions } };
}

/** El comando que la web ofrece copiar. Seguro de pegar porque la dirección y la rama ya se validaron. */
export const qaCloneCommand = (r: Pick<QaRepo, 'url' | 'branch'>) => `git clone --branch ${r.branch} ${r.url}`;

/** Cualquiera del grupo registra repositorios; editarlos o quitarlos, quien lo registró o un administrador. */
export const canManageQaRepo = (repo: Pick<QaRepo, 'createdBy'>, actor: { id: Id; isAdmin: boolean }) =>
  actor.isAdmin || (repo.createdBy !== null && repo.createdBy === actor.id);
