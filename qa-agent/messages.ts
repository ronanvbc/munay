/**
 * Textos de la consola del agente, en el idioma del equipo (español o inglés). Este programa corre
 * fuera de la web, así que lleva sus propios textos en lugar de los catálogos de src/locales.
 */
export type Lang = 'es' | 'en';

export function systemLang(env = process.env): Lang {
  const raw = env.MUNAY_QA_LANG || env.LC_ALL || env.LC_MESSAGES || env.LANG || Intl.DateTimeFormat().resolvedOptions().locale || '';
  return raw.toLowerCase().startsWith('es') ? 'es' : 'en';
}

const es = {
  help: (port: number) => `Agente local de Munay · Automatización QA

Uso:
  node munay-qa.mjs --munay <dirección de tu Munay>   la primera vez (p. ej. --munay https://munay.miempresa.com)
  node munay-qa.mjs                                   las siguientes (recuerda la dirección)

Opciones:
  --puerto <n>   puerto local (por defecto ${port}; si lo cambias, indícalo también en la web)
  olvidar        desconecta todos los navegadores y olvida las carpetas vinculadas
  --version      versión del agente
  --ayuda        esta ayuda

El agente solo escucha en este equipo (127.0.0.1) y solo atiende a la web de Munay indicada.
Lee tus carpetas de pruebas para listarlas; nunca envía el contenido de los archivos ni tus credenciales.`,
  nodeTooOld: (v: string) => `Este agente necesita Node.js 22 o superior (tienes ${v}). Descárgalo de https://nodejs.org`,
  missingMunay: 'Falta la dirección de tu Munay: node munay-qa.mjs --munay https://tu-munay',
  badMunay: 'Dirección de Munay no válida: debe empezar por https:// (o http:// en tu propio equipo).',
  badPort: 'Puerto no válido: usa un número entre 1024 y 65535.',
  munayChanged: (from: string) => `La dirección de Munay cambió (antes: ${from}). Los navegadores enlazados antes tendrán que enlazarse de nuevo.`,
  forgotten: 'Listo: se desconectaron todos los navegadores y se olvidaron las carpetas vinculadas.',
  portInUse: (port: number) => `El puerto ${port} ya está en uso. ¿Ya tienes el agente abierto en otra ventana? Si no, usa --puerto con otro número.`,
  listening: (port: number, origin: string) => `Agente de Munay QA escuchando en http://127.0.0.1:${port}\nAtiende solo a: ${origin}\nPara cerrarlo: Ctrl+C`,
  code: (code: string, minutes: number) =>
    `\nCódigo de enlace: ${code}   (válido ${minutes} min)\nEscríbelo en Munay → Automatización QA → un repositorio → «Tu copia local».\n`,
  paired: 'Navegador enlazado.',
  pairFailed: (reason: string): string =>
    reason === 'badCode'
      ? 'Código de enlace incorrecto.'
      : reason === 'codeExpired'
        ? 'El código de enlace caducó.'
        : 'Demasiados intentos con un código incorrecto.',
  linked: (folder: string) => `Carpeta vinculada: ${folder}`,
  unlinked: 'Carpeta desvinculada.',
  runStarted: (command: string) => `Ejecutando: ${command}`,
  runEnded: (status: string, scenarios: number | null, failed: number | null): string => {
    const detail = scenarios === null ? '' : ` (escenarios: ${scenarios}, fallaron: ${failed ?? 0})`;
    return `${{ passed: 'Ejecución terminada: pasó', failed: 'Ejecución terminada: falló', stopped: 'Ejecución detenida', error: 'Ejecución terminada con error', running: 'Ejecutando' }[status] ?? status}${detail}.`;
  },
  configSaved: (file: string, keys: number) =>
    keys > 0 ? `Configuración guardada en ${file} (${keys} ${keys === 1 ? 'clave' : 'claves'}).` : `Configuración copiada a ${file}.`,
  rejectedOrigin: (origin: string, expected: string) =>
    `Rechazada una petición desde ${origin}. Solo se atiende a ${expected}. Si esa es tu Munay, reinicia con: node munay-qa.mjs --munay ${origin}`,
};

const en: typeof es = {
  help: (port) => `Munay local agent · QA automation

Usage:
  node munay-qa.mjs --munay <your Munay address>   the first time (e.g. --munay https://munay.mycompany.com)
  node munay-qa.mjs                                the next times (it remembers the address)

Options:
  --puerto <n>   local port (default ${port}; if you change it, set it in the web too)
  olvidar        disconnects every browser and forgets the linked folders
  --version      agent version
  --ayuda        this help

The agent only listens on this machine (127.0.0.1) and only serves the given Munay site.
It reads your test folders to list them; it never sends file contents or your credentials.`,
  nodeTooOld: (v) => `This agent needs Node.js 22 or later (you have ${v}). Get it from https://nodejs.org`,
  missingMunay: 'Missing your Munay address: node munay-qa.mjs --munay https://your-munay',
  badMunay: 'Invalid Munay address: it must start with https:// (or http:// on your own machine).',
  badPort: 'Invalid port: use a number between 1024 and 65535.',
  munayChanged: (from) => `The Munay address changed (before: ${from}). Browsers paired before will need to pair again.`,
  forgotten: 'Done: every browser was disconnected and the linked folders were forgotten.',
  portInUse: (port) => `Port ${port} is already in use. Is the agent already open in another window? If not, use --puerto with another number.`,
  listening: (port, origin) => `Munay QA agent listening on http://127.0.0.1:${port}\nOnly serves: ${origin}\nTo stop it: Ctrl+C`,
  code: (code, minutes) => `\nPairing code: ${code}   (valid for ${minutes} min)\nType it in Munay → QA automation → a repository → “Your local copy”.\n`,
  paired: 'Browser paired.',
  pairFailed: (reason) =>
    reason === 'badCode' ? 'Wrong pairing code.' : reason === 'codeExpired' ? 'The pairing code expired.' : 'Too many attempts with a wrong code.',
  linked: (folder) => `Folder linked: ${folder}`,
  unlinked: 'Folder unlinked.',
  runStarted: (command) => `Running: ${command}`,
  runEnded: (status, scenarios, failed) => {
    const detail = scenarios === null ? '' : ` (scenarios: ${scenarios}, failed: ${failed ?? 0})`;
    return `${{ passed: 'Run finished: passed', failed: 'Run finished: failed', stopped: 'Run stopped', error: 'Run finished with an error', running: 'Running' }[status] ?? status}${detail}.`;
  },
  configSaved: (file, keys) => (keys > 0 ? `Configuration saved in ${file} (${keys} ${keys === 1 ? 'key' : 'keys'}).` : `Configuration copied to ${file}.`),
  rejectedOrigin: (origin, expected) =>
    `Rejected a request from ${origin}. Only ${expected} is served. If that is your Munay, restart with: node munay-qa.mjs --munay ${origin}`,
};

export const messages = (lang: Lang) => (lang === 'es' ? es : en);
