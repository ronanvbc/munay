// Compila el servidor a JavaScript para producción (dist-server/). Así `npm start` arranca con
// `node`, sin TypeScript ni herramientas de desarrollo instaladas en el servidor.
//
// Las dependencias de npm (mssql…) no se empaquetan: se instalan con `npm ci --omit=dev`.
// Las migraciones SQL no se copian: se leen de la carpeta db/ del proyecto.
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

const outdir = 'dist-server';
rmSync(outdir, { recursive: true, force: true });

await build({
  entryPoints: {
    index: 'server/index.ts',
    'cli/schema': 'server/cli/schema.ts',
    'cli/reset-password': 'server/cli/reset-password.ts',
    'cli/import-sqlite': 'server/cli/import-sqlite.ts',
    'cli/crear-admin': 'server/cli/crear-admin.ts',
  },
  outdir,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  packages: 'external',
  sourcemap: true,
  logLevel: 'warning',
});

console.log(`Servidor compilado en ${outdir}/ (index.js y cli/*.js)`);
