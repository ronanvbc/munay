import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { QA_AGENT_REPO_ID } from '../shared/qaAgent';
import { QA_FRAMEWORKS, type QaFramework } from '../shared/qa';

/** Configuración del agente, en `~/.munay-qa/config.json` (o en MUNAY_QA_HOME). Solo la lee el agente. */
export interface AgentConfig {
  /** Web de Munay a la que atiende (`https://munay.miempresa.com`). */
  munay: string | null;
  port: number | null;
  /** Hash SHA-256 de cada token entregado a un navegador (nunca el token). */
  tokens: { hash: string; createdAt: number }[];
  /** Repositorio de Munay → carpeta local de esta persona. */
  repos: Record<string, { folder: string; framework: QaFramework; linkedAt: number; previousFolder?: string }>;
}

export const MAX_TOKENS = 20;

const configDir = () => process.env.MUNAY_QA_HOME || join(homedir(), '.munay-qa');
const configFile = () => join(configDir(), 'config.json');

export const emptyConfig = (): AgentConfig => ({ munay: null, port: null, tokens: [], repos: {} });

/** `https://Munay.Empresa.com/algo/` → `https://munay.empresa.com` (el «Origin» que envía el navegador). */
export function normalizeOrigin(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return null;
  return url.origin;
}

/** Lee la configuración; lo que no tenga la forma esperada se descarta (no se arrastran datos raros). */
export async function loadConfig(): Promise<AgentConfig> {
  const raw = await readFile(configFile(), 'utf8').catch(() => null);
  if (raw === null) return emptyConfig();
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return emptyConfig();
  }
  const config = emptyConfig();
  if (typeof data.munay === 'string') config.munay = normalizeOrigin(data.munay);
  if (Number.isInteger(data.port) && (data.port as number) > 0 && (data.port as number) < 65536) config.port = data.port as number;
  if (Array.isArray(data.tokens))
    config.tokens = data.tokens
      .filter((t): t is { hash: string; createdAt: number } => /^[0-9a-f]{64}$/.test(t?.hash) && typeof t?.createdAt === 'number')
      .slice(-MAX_TOKENS);
  if (data.repos && typeof data.repos === 'object')
    for (const [id, r] of Object.entries(data.repos as Record<string, { folder?: unknown; framework?: unknown; linkedAt?: unknown; previousFolder?: unknown }>))
      if (QA_AGENT_REPO_ID.test(id) && typeof r?.folder === 'string' && (QA_FRAMEWORKS as readonly unknown[]).includes(r.framework))
        config.repos[id] = {
          folder: r.folder,
          framework: r.framework as QaFramework,
          linkedAt: typeof r.linkedAt === 'number' ? r.linkedAt : 0,
          ...(typeof r.previousFolder === 'string' ? { previousFolder: r.previousFolder } : {}),
        };
  return config;
}

/** Guarda escribiendo primero un archivo temporal: un corte a mitad no deja la configuración rota. */
export async function saveConfig(config: AgentConfig): Promise<void> {
  await mkdir(configDir(), { recursive: true, mode: 0o700 });
  const tmp = `${configFile()}.tmp`;
  await writeFile(tmp, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  await rename(tmp, configFile());
  await chmod(configFile(), 0o600).catch(() => undefined);
}
