// Compila el agente local de Automatización QA (qa-agent/) en UN solo archivo sin dependencias:
// dist-agent/munay-qa.mjs. Cada persona lo descarga desde su Munay y lo ejecuta con `node`.
//
// No se minifica a propósito: es software libre que corre en el equipo de cada persona, y debe
// poder leerse qué hace. El servidor calcula su huella (SHA-256) para avisar de versiones nuevas.
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

const outdir = 'dist-agent';
rmSync(outdir, { recursive: true, force: true });

await build({
  entryPoints: { 'munay-qa': 'qa-agent/cli.ts' },
  outdir,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  legalComments: 'none',
  banner: {
    js: '// munay-qa · agente local de Automatización QA de Munay (AGPL-3.0-only).\n// Uso: node munay-qa.mjs --munay https://tu-munay   ·   Ayuda: node munay-qa.mjs --ayuda',
  },
  logLevel: 'warning',
});

console.log(`Agente compilado en ${outdir}/munay-qa.mjs`);
