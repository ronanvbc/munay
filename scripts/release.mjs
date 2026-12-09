// Empaqueta una versión de munay para el servidor: `npm run release`.
//
// Compila en tu equipo (el servidor no necesita TypeScript, Vite ni herramientas de desarrollo:
// menos memoria, disco y paquetes expuestos) y deja en release/ un único archivo:
//
//   release/munay-AAAAMMDD-HHMM.tar.gz
//     munay-AAAAMMDD-HHMM/
//       dist/ dist-server/ db/   web y servidor compilados, y el SQL del esquema
//       dist-agent/              el agente local de Automatización QA (se descarga desde la web)
//       deploy/                  instalar.sh, actualizar.sh, copia-seguridad.sh, restaurar.sh…
//       scripts/sql/             logins de mínimo privilegio
//       package.json package-lock.json .npmrc LICENSE VERSION
//
// En el servidor: `tar -xzf munay-….tar.gz && sudo bash munay-…/deploy/instalar.sh` la primera vez,
// y `…/deploy/actualizar.sh` en las siguientes. Ver deploy/README.md.
import { execFileSync, execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// En Windows npm es un .cmd y necesita la shell; se le pasa una sola cadena (los argumentos son fijos,
// nunca datos de fuera) porque pasar `args` junto con `shell: true` está obsoleto en Node (DEP0190).
const run = (cmd, args) =>
  process.platform === 'win32' ? execSync([cmd, ...args].join(' '), { stdio: 'inherit' }) : execFileSync(cmd, args, { stdio: 'inherit' });

const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const version = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
const name = `munay-${version}`;

console.log('1/3 Comprobaciones (tipos, lint, código sin usar y pruebas)…');
if (!process.argv.includes('--sin-pruebas')) run('npm', ['run', '-s', 'check']);

console.log('2/3 Compilando…');
run('npm', ['run', '-s', 'build']);

console.log('3/3 Empaquetando…');
const stage = join('release', name);
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
// LICENSE viaja con cada copia: la AGPL exige entregar el texto de la licencia junto al programa.
for (const item of ['dist', 'dist-server', 'dist-agent', 'db', 'deploy', 'scripts/sql', 'package.json', 'package-lock.json', '.npmrc', 'LICENSE'])
  cpSync(item, join(stage, item), { recursive: true });
writeFileSync(join(stage, 'VERSION'), `${version}\n`);

// Los scripts de bash se ejecutan en Linux: deben llevar finales de línea LF.
for (const f of ['instalar.sh', 'actualizar.sh', 'copia-seguridad.sh', 'restaurar.sh', 'comun.sh']) {
  const p = join(stage, 'deploy', f);
  if (existsSync(p) && readFileSync(p, 'utf8').includes('\r')) throw new Error(`${p} tiene finales de línea CRLF: bash fallaría en Linux.`);
}

const file = `${name}.tar.gz`;
// `tar` existe en Windows 10+ y en Linux; rutas relativas para no depender de letras de unidad.
execFileSync('tar', ['-czf', file, name], { cwd: 'release', stdio: 'inherit' });
rmSync(stage, { recursive: true, force: true });
console.log(`\nListo: release/${file}`);
console.log(`Súbelo al servidor (p. ej. scp release/${file} root@IP:) y sigue deploy/README.md.`);
