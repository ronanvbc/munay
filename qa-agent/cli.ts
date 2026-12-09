/**
 * munay-qa: agente local de Automatización QA. Lo ejecuta cada persona en su equipo:
 *
 *   node munay-qa.mjs --munay https://tu-munay      (la primera vez)
 *   node munay-qa.mjs                               (las siguientes)
 *
 * Se compila en un solo archivo sin dependencias (scripts/build-agent.mjs) y lo descarga cada
 * persona desde su propio Munay, así siempre coincide con la versión de la web.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { QA_AGENT_DEFAULT_PORT, QA_AGENT_PROTOCOL } from '../shared/qaAgent';
import { loadConfig, normalizeOrigin, saveConfig } from './config';
import { messages, systemLang } from './messages';
import { CODE_MINUTES, Pairing } from './pairing';
import { RunManager } from './runner';
import { createAgentServer } from './server';

const t = messages(systemLang());
const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

/** Huella del propio archivo: si el servidor ofrece otro distinto, la web avisa de que hay versión nueva. */
const ownSha256 = () => {
  try {
    return createHash('sha256')
      .update(readFileSync(fileURLToPath(import.meta.url)))
      .digest('hex');
  } catch {
    return 'desconocida';
  }
};

async function main() {
  if (args.includes('--ayuda') || args.includes('--help') || args.includes('-h')) return console.log(t.help(QA_AGENT_DEFAULT_PORT));
  if (args.includes('--version')) return console.log(`munay-qa · protocolo ${QA_AGENT_PROTOCOL} · ${ownSha256().slice(0, 12)}`);
  if (Number(process.versions.node.split('.')[0]) < 22) fail(t.nodeTooOld(process.versions.node));

  const config = await loadConfig();
  if (args[0] === 'olvidar') {
    config.tokens = [];
    config.repos = {};
    await saveConfig(config);
    return console.log(t.forgotten);
  }

  const munayArg = option('--munay');
  if (munayArg !== undefined) {
    const origin = normalizeOrigin(munayArg) ?? fail(t.badMunay);
    if (config.munay && config.munay !== origin) {
      console.log(t.munayChanged(config.munay));
      config.tokens = [];
    }
    config.munay = origin;
  }
  if (!config.munay) {
    console.log(t.help(QA_AGENT_DEFAULT_PORT));
    fail(`\n${t.missingMunay}`);
  }
  const origin = config.munay as string;

  const portArg = option('--puerto') ?? option('--port');
  if (portArg !== undefined) {
    const port = Number(portArg);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) fail(t.badPort);
    config.port = port;
  }
  const port = config.port ?? QA_AGENT_DEFAULT_PORT;
  await saveConfig(config);

  let ready = false;
  const pairing = new Pairing((code, minutes) => {
    if (ready) console.log(t.code(code, minutes));
  });
  const time = () => new Date().toLocaleTimeString();
  const runs = new RunManager((e) => {
    if (e.kind === 'runStarted') console.log(`[${time()}] ${t.runStarted(e.command)}`);
    else console.log(`[${time()}] ${t.runEnded(e.state.status, e.state.summary.scenarios, e.state.summary.failed)}`);
  });
  // Ctrl+C o cerrar la ventana: no se dejan pruebas corriendo solas.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(signal, () => {
      runs.shutdown();
      process.exit(0);
    });
  const server = createAgentServer({
    origin,
    config,
    save: () => saveConfig(config),
    pairing,
    sha256: ownSha256(),
    runs,
    onEvent: (e) => {
      const time = new Date().toLocaleTimeString();
      if (e.kind === 'paired') console.log(`[${time}] ${t.paired}`);
      if (e.kind === 'pairFailed') console.log(`[${time}] ${t.pairFailed(e.reason)}`);
      if (e.kind === 'linked') console.log(`[${time}] ${t.linked(e.folder)}`);
      if (e.kind === 'unlinked') console.log(`[${time}] ${t.unlinked}`);
      if (e.kind === 'configSaved') console.log(`[${time}] ${t.configSaved(e.file, e.keys)}`);
      if (e.kind === 'rejectedOrigin') console.log(`[${time}] ${t.rejectedOrigin(e.origin, origin)}`);
    },
  });
  server.on('error', (e: NodeJS.ErrnoException) => fail(e.code === 'EADDRINUSE' ? t.portInUse(port) : String(e)));
  server.listen(port, '127.0.0.1', () => {
    console.log(t.listening(port, origin));
    ready = true;
    console.log(t.code(pairing.current, CODE_MINUTES));
  });
}

void main();
