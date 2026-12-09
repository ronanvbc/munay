import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { delimiter, isAbsolute, join } from 'node:path';
import { QA_RUN_LIMITS, QA_RUN_TAG, type QaCatalog, type QaRunLog, type QaRunRequest, type QaRunState, type QaRunSummary } from '../shared/qaAgent';
import { karateArgs } from '../shared/qaRun';

/**
 * Ejecuta pruebas en el equipo de la persona (Fase 3). Reglas:
 *   - La web nunca envía un comando: envía qué runner, ambiente, feature y tags; aquí se comprueba
 *     todo contra el catálogo y se arman los argumentos (solo caracteres seguros, ver `isSafeArg`).
 *   - Se lanza Maven/Gradle sin consola intermedia, salvo en Windows con un `.cmd`, que lo exige:
 *     ahí cada argumento va entre comillas y ninguno puede contener comillas, `%`, `&`, `|`…
 *   - Una ejecución a la vez. La salida queda solo en memoria del agente (no en disco ni en Munay).
 */

export class RunError extends Error {
  constructor(public code: 'runInProgress' | 'toolNotFound' | 'invalidRun' | 'noRun' | 'noReport') {
    super(code);
  }
}

const isWindows = process.platform === 'win32';

async function isFile(path: string): Promise<boolean> {
  return stat(path).then(
    (s) => s.isFile(),
    () => false,
  );
}

/** Busca un ejecutable en el PATH (en Windows con las extensiones de PATHEXT). */
async function inPath(name: string, env = process.env): Promise<string | null> {
  const exts = isWindows ? (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
  for (const dir of (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean)) {
    if (!isAbsolute(dir)) continue;
    for (const ext of exts) if (await isFile(join(dir, name + ext.toLowerCase()))) return join(dir, name + ext.toLowerCase());
  }
  return null;
}

/**
 * Maven o Gradle para este proyecto: el wrapper del repositorio (`mvnw`, `gradlew`), lo indicado en
 * MUNAY_QA_MAVEN / MUNAY_QA_GRADLE, MAVEN_HOME / GRADLE_HOME, o el del PATH.
 */
export async function findTool(folder: string, tool: 'maven' | 'gradle', env = process.env): Promise<string | null> {
  const wrapper = tool === 'maven' ? (isWindows ? 'mvnw.cmd' : 'mvnw') : isWindows ? 'gradlew.bat' : 'gradlew';
  if (await isFile(join(folder, wrapper))) return join(folder, wrapper);
  const explicit = tool === 'maven' ? env.MUNAY_QA_MAVEN : env.MUNAY_QA_GRADLE;
  if (explicit && isAbsolute(explicit) && (await isFile(explicit))) return explicit;
  const name = tool === 'maven' ? 'mvn' : 'gradle';
  const home = tool === 'maven' ? (env.MAVEN_HOME ?? env.M2_HOME) : env.GRADLE_HOME;
  if (home) for (const ext of isWindows ? ['.cmd', '.bat'] : ['']) if (await isFile(join(home, 'bin', name + ext))) return join(home, 'bin', name + ext);
  return inPath(name, env);
}

/** Comprueba la petición contra el catálogo y devuelve lo que se va a lanzar. */
export function checkRequest(raw: unknown, catalog: QaCatalog): QaRunRequest {
  if (typeof raw !== 'object' || raw === null) throw new RunError('invalidRun');
  const r = raw as Record<string, unknown>;
  const runner = catalog.runners.find((x) => x.className === r.runner);
  if (!runner) throw new RunError('invalidRun');
  let env: string | null = null;
  if (r.env !== null && r.env !== undefined) {
    if (typeof r.env !== 'string' || !catalog.envs.some((e) => e.name === r.env)) throw new RunError('invalidRun');
    env = r.env;
  }
  let target: QaRunRequest['target'] = null;
  if (r.target !== null && r.target !== undefined) {
    const t = r.target as Record<string, unknown>;
    const feature = catalog.features.find((f) => f.path === t?.path);
    if (!feature) throw new RunError('invalidRun');
    if (t.line !== undefined && !feature.scenarios.some((s) => s.line === t.line)) throw new RunError('invalidRun');
    target = { path: feature.path, ...(typeof t.line === 'number' ? { line: t.line } : {}) };
  }
  const tags = r.tags ?? [];
  if (!Array.isArray(tags) || tags.length > QA_RUN_LIMITS.tags || !tags.every((x) => typeof x === 'string' && QA_RUN_TAG.test(x)))
    throw new RunError('invalidRun');
  if (typeof (r.keepRunnerTags ?? true) !== 'boolean') throw new RunError('invalidRun');
  return { runner: runner.className, env, target, tags: tags as string[], keepRunnerTags: (r.keepRunnerTags as boolean | undefined) ?? true };
}

/** Códigos de color de la consola (ESC [ … letra). */
// biome-ignore lint/suspicious/noControlCharactersInRegex: justamente se buscan esos caracteres para quitarlos.
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;

/** Texto de una línea de salida: UTF-8 si lo es; si no, Windows-1252 (Java en Windows escribe así). */
function decodeLine(buf: Buffer): string {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    text = new TextDecoder('windows-1252').decode(buf);
  }
  return text.replace(/\r$/, '').replace(ANSI, '').slice(0, QA_RUN_LIMITS.lineLength);
}

/** Lee el resumen de Karate y de Maven/Gradle de cada línea de salida. */
export function readSummaryLine(line: string, summary: QaRunSummary): void {
  const scenarios = /^\s*scenarios:\s*(\d+)\s*\|\s*passed:\s*(\d+)\s*\|\s*failed:\s*(\d+)/.exec(line);
  if (scenarios) [summary.scenarios, summary.passed, summary.failed] = [Number(scenarios[1]), Number(scenarios[2]), Number(scenarios[3])];
  const features = /^\s*features:\s*(\d+)\s*\|/.exec(line);
  if (features) summary.features = Number(features[1]);
  if (/BUILD SUCCESS(FUL)?\b/.test(line)) summary.build = 'success';
  if (/BUILD FAIL(URE|ED)\b/.test(line)) summary.build = 'failure';
}

interface Active {
  state: QaRunState;
  child: ChildProcess;
  stopping: boolean;
  reportPath: string;
}

export class RunManager {
  private active: Active | null = null;
  private last: QaRunState | null = null;
  private lastReport: string | null = null;
  private lines: string[] = [];
  private first = 0;
  private inFailures = false;

  constructor(private onEvent: (e: { kind: 'runStarted'; command: string } | { kind: 'runEnded'; state: QaRunState }) => void = () => undefined) {}

  get running(): boolean {
    return this.active !== null;
  }

  async start(repoId: string, folder: string, catalog: QaCatalog, rawRequest: unknown, now = Date.now): Promise<QaRunState> {
    if (this.active) throw new RunError('runInProgress');
    const request = checkRequest(rawRequest, catalog);
    const runner = catalog.runners.find((r) => r.className === request.runner);
    if (!runner) throw new RunError('invalidRun');
    const { tool, args } = karateArgs(
      {
        buildTool: catalog.buildTool,
        runner,
        env: request.env,
        target: request.target ?? undefined,
        tags: request.tags,
        keepRunnerTags: request.keepRunnerTags,
        classpathRoots: catalog.classpathRoots,
      },
      true,
    );
    const exe = await findTool(folder, tool);
    if (!exe || /["%!^&|<>\r\n]/.test(exe)) throw new RunError('toolNotFound');

    const quoted = args.map((a) => `"${a}"`);
    const command = `"${exe}" ${quoted.join(' ')}`;
    const viaShell = isWindows && /\.(cmd|bat)$/i.test(exe);
    // Un .cmd en Windows solo se puede lanzar con cmd.exe: la línea va armada con argumentos seguros.
    const child = viaShell
      ? spawn(command, { cwd: folder, shell: true, windowsHide: true, env: process.env })
      : spawn(exe, args, { cwd: folder, windowsHide: true, detached: !isWindows, env: process.env });

    const state: QaRunState = {
      id: randomUUID(),
      repoId,
      command,
      request,
      status: 'running',
      startedAt: now(),
      endedAt: null,
      exitCode: null,
      summary: { features: null, scenarios: null, passed: null, failed: null, build: null },
      failures: [],
      report: false,
    };
    this.lines = [];
    this.first = 0;
    this.inFailures = false;
    this.lastReport = null;
    const active: Active = {
      state,
      child,
      stopping: false,
      reportPath: join(folder, tool === 'gradle' ? 'build' : 'target', 'karate-reports', 'karate-summary.html'),
    };
    this.active = active;
    this.last = state;

    const pending: Record<'out' | 'err', Buffer> = { out: Buffer.alloc(0), err: Buffer.alloc(0) };
    const feed = (which: 'out' | 'err', chunk: Buffer) => {
      let buf = Buffer.concat([pending[which], chunk]);
      for (let i = buf.indexOf(10); i >= 0; i = buf.indexOf(10)) {
        this.push(decodeLine(buf.subarray(0, i)), state);
        buf = buf.subarray(i + 1);
      }
      // Una línea gigante sin salto se corta para no crecer sin límite.
      if (buf.length > QA_RUN_LIMITS.lineLength * 4) {
        this.push(decodeLine(buf), state);
        buf = Buffer.alloc(0);
      }
      pending[which] = buf;
    };
    child.stdout?.on('data', (c: Buffer) => feed('out', c));
    child.stderr?.on('data', (c: Buffer) => feed('err', c));
    const finish = async (code: number | null, error?: Error) => {
      if (this.active !== active) return;
      for (const which of ['out', 'err'] as const) if (pending[which].length) this.push(decodeLine(pending[which]), state);
      if (error) this.push(`munay-qa: ${error.message}`, state);
      state.endedAt = now();
      state.exitCode = code;
      state.status = active.stopping ? 'stopped' : code === 0 ? 'passed' : state.summary.scenarios !== null ? 'failed' : 'error';
      const report = await stat(active.reportPath).catch(() => null);
      state.report = report !== null && report.mtimeMs >= state.startedAt - 2000;
      if (state.report) this.lastReport = active.reportPath;
      this.active = null;
      this.onEvent({ kind: 'runEnded', state });
    };
    child.on('error', (e) => void finish(null, e));
    child.on('close', (code) => void finish(code));
    this.onEvent({ kind: 'runStarted', command });
    return state;
  }

  private push(line: string, state: QaRunState) {
    readSummaryLine(line, state.summary);
    // Bloque «failed features:» del final de Karate: qué falló y por qué.
    if (/^\s*failed features:\s*$/i.test(line)) this.inFailures = true;
    else if (this.inFailures) {
      if (!line.trim() || /^={5,}/.test(line) || /^\[(INFO|ERROR|WARNING)\]/.test(line)) this.inFailures = false;
      else if (state.failures.length < QA_RUN_LIMITS.failures) state.failures.push(line.trim());
    }
    this.lines.push(line);
    if (this.lines.length > QA_RUN_LIMITS.keptLines) {
      const drop = this.lines.length - QA_RUN_LIMITS.keptLines;
      this.lines.splice(0, drop);
      this.first += drop;
    }
  }

  /** La última ejecución y sus líneas desde `since` (como mucho una página). */
  log(since: number): QaRunLog {
    const from = Math.max(since, this.first);
    const start = from - this.first;
    const lines = this.lines.slice(start, start + QA_RUN_LIMITS.pageLines);
    return { run: this.last, first: from, lines, next: from + lines.length };
  }

  /** Detiene la ejecución en curso con todos sus procesos (Maven arranca otro Java para las pruebas). */
  stop(): void {
    const active = this.active;
    if (!active?.child.pid) throw new RunError('noRun');
    active.stopping = true;
    killTree(active.child);
  }

  /** Abre el reporte HTML de la última ejecución con el programa predeterminado del equipo. */
  openReport(): void {
    const path = this.lastReport;
    if (!path) throw new RunError('noReport');
    const [cmd, args] = isWindows ? ['explorer.exe', [path]] : process.platform === 'darwin' ? ['open', [path]] : ['xdg-open', [path]];
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => undefined);
    child.unref();
  }

  /** Al cerrar el agente, no deja pruebas corriendo solas. */
  shutdown(): void {
    if (this.active) {
      this.active.stopping = true;
      killTree(this.active.child);
    }
  }
}

function killTree(child: ChildProcess): void {
  if (!child.pid) return;
  if (isWindows) execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => undefined);
  else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      child.kill('SIGTERM');
    }
  }
}
