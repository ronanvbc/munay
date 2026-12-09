import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { applyChanges, copyLocalConfig, escapeProperties, isSecretKey, parseConfig, readLocalConfig, writeLocalConfig } from './localConfig';

const roots: string[] = [];
async function project(files: Record<string, string | Buffer>, git = false): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'munay-qa-cfg-'));
  roots.push(root);
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
  if (git) execFileSync('git', ['init', '-q'], { cwd: root });
  return root;
}
afterAll(async () => {
  for (const r of roots) await rm(r, { recursive: true, force: true });
});

const TEMPLATE = [
  '# Plantilla: copia como local.properties',
  '',
  '# ── Ventas ──────────────',
  'ventas.username=tu_usuario',
  'ventas.password=',
  '# Perfil de aprobación (opcional)',
  '# ventas.username.aprobador=',
  '',
  '# Nota: esto es un comentario, no una clave',
  'db.url=jdbc:mysql://host/db',
  '',
].join('\n');

describe('lectura de .properties', () => {
  it('una clave de ejemplo comentada en la cabecera no le quita su sitio a la clave activa', async () => {
    const root = await project({ 'a.properties.example': '# Cabecera\n#   ventas.password=…\n\n# Ventas\nventas.user=\nventas.password=\n' });
    const keys = (await readLocalConfig(root)).files[0].keys;
    expect(keys.map((k) => [k.key, k.description, k.optional])).toEqual([
      ['ventas.user', 'Ventas', false],
      ['ventas.password', 'Ventas', false],
    ]);
  });

  it('claves, comentarios como descripción, opcionales y continuaciones con \\', () => {
    const entries = parseConfig(`${TEMPLATE}\nlargo=uno\\\n    dos\n`, 'properties');
    expect(entries.map((e) => [e.key, e.commented, e.description])).toEqual([
      ['ventas.username', false, 'Ventas'],
      ['ventas.password', false, 'Ventas'],
      ['ventas.username.aprobador', true, 'Perfil de aprobación (opcional)'],
      ['db.url', false, 'Nota: esto es un comentario, no una clave'],
      ['largo', false, ''],
    ]);
    expect(entries[4].value).toBe('unodos');
  });

  it('escapa como Java: barras, saltos y lo que no es ASCII', () => {
    expect(escapeProperties('a\\b\nc ñ$')).toBe('a\\\\b\\nc \\u00f1$');
    expect(escapeProperties(' empieza')).toBe('\\ empieza');
    const [e] = parseConfig(`k=${escapeProperties('pässw\\rd $x')}`, 'properties');
    expect(e.value).toBe('pässw\\rd $x');
  });

  it('secretos por nombre', () => {
    expect(['db.password', 'API_TOKEN', 'empresa.key', 'cliente_secret', 'gestisaf.pwd'].every(isSecretKey)).toBe(true);
    expect(['db.url', 'username', 'keyboard.layout', 'onboarding.nro.doc'].some(isSecretKey)).toBe(false);
  });
});

describe('cambios: solo se tocan las líneas de esas claves', () => {
  const file = ['# mío', 'a=1', '# b=viejo', 'c=3\\', '  sigue', 'd=4', ''].join('\r\n');

  it('cambia, descomenta, añade y quita; conserva comentarios, orden y fin de línea CRLF', () => {
    const out = applyChanges(file, 'properties', { a: 'nuevo', b: 'ya', e: '5' }, ['c']);
    expect(out).toBe(['# mío', 'a=nuevo', 'b=ya', 'd=4', 'e=5', ''].join('\r\n'));
  });

  it('una clave nueva va junto a su familia, no al final', () => {
    const text = ['qa.app.user=a', 'qa.app.password=b', '', 'otra.cosa=1', 'db.url=x', ''].join('\n');
    expect(applyChanges(text, 'properties', { 'victor.app.user': 'v', 'db.user': 'u', suelta: 's' }, [])).toBe(
      ['qa.app.user=a', 'victor.app.user=v', 'qa.app.password=b', '', 'otra.cosa=1', 'db.url=x', 'db.user=u', 'suelta=s', ''].join('\n'),
    );
  });

  it('.env: comillas cuando hace falta', () => {
    const out = applyChanges('A=1\n# B=\n', 'env', { A: 'con espacio', B: "it's $x" }, []);
    expect(out).toBe("A='con espacio'\nB=\"it's \\$x\"\n");
    expect(parseConfig(out, 'env').map((e) => e.value)).toEqual(['con espacio', "it's $x"]);
  });
});

describe('archivo de configuración del proyecto', () => {
  it('lee plantilla y archivo sin devolver secretos; marca lo que falta y lo que quedó con el valor de ejemplo', async () => {
    const root = await project({
      'local.properties.example': TEMPLATE,
      'local.properties': 'ventas.username=tu_usuario\nventas.password=MuySecreta$1\nqa.ventas.password=OtraSecreta\n',
      '.gitignore': 'local.properties\n',
    });
    const { files } = await readLocalConfig(root);
    expect(files).toHaveLength(1);
    const f = files[0];
    expect([f.path, f.template, f.exists, f.git]).toEqual(['local.properties', 'local.properties.example', true, 'noGit']);
    const byKey = Object.fromEntries(f.keys.map((k) => [k.key, k]));
    expect(byKey['ventas.username']).toMatchObject({ set: true, placeholder: true, value: 'tu_usuario', secret: false, optional: false });
    expect(byKey['ventas.password']).toMatchObject({ set: true, secret: true, value: null });
    expect(byKey['ventas.username.aprobador']).toMatchObject({ set: false, optional: true });
    expect(byKey['db.url']).toMatchObject({ set: false, optional: false });
    expect(byKey['qa.ventas.password']).toMatchObject({ set: true, secret: true, value: null, inTemplate: false });
    expect(JSON.stringify(files)).not.toMatch(/MuySecreta|OtraSecreta/);
  });

  it('guarda en el archivo (o lo crea desde la plantilla) y conserva los bytes de lo demás', async () => {
    const latin1 = Buffer.from('# configuración\nventas.username=ana\n', 'latin1');
    const root = await project({ 'local.properties.example': TEMPLATE, 'local.properties': latin1 });
    await writeLocalConfig(root, 'local.properties', { 'ventas.password': 'nueva$ñ' }, []);
    const bytes = await readFile(join(root, 'local.properties'));
    expect(bytes.subarray(0, latin1.length).equals(latin1)).toBe(true);
    expect(bytes.toString('latin1').endsWith('ventas.password=nueva$\\u00f1\n')).toBe(true);

    const fresh = await project({ 'cfg/.env.example': 'API_URL=http://x\nAPI_TOKEN=\n' });
    await writeLocalConfig(fresh, 'cfg/.env', { API_TOKEN: 'abc' }, []);
    expect(await readFile(join(fresh, 'cfg/.env'), 'utf8')).toBe('API_URL=http://x\nAPI_TOKEN=abc\n');
  });

  it('no escribe si git no lo ignora (se subiría la contraseña); sí si lo ignora', async () => {
    const root = await project({ 'local.properties.example': TEMPLATE, 'local.properties': 'a=1\n' }, true);
    expect((await readLocalConfig(root)).files[0].git).toBe('notIgnored');
    await expect(writeLocalConfig(root, 'local.properties', { a: '2' }, [])).rejects.toMatchObject({ code: 'configNotIgnored' });
    await writeFile(join(root, '.gitignore'), 'local.properties\n');
    expect((await readLocalConfig(root)).files[0].git).toBe('ignored');
    await writeLocalConfig(root, 'local.properties', { a: '2' }, []);
    expect(await readFile(join(root, 'local.properties'), 'utf8')).toBe('a=2\n');
  });

  it('solo archivos con plantilla, claves válidas y sin salir de la carpeta', async () => {
    const root = await project({ 'local.properties.example': TEMPLATE, 'otro.properties': 'x=1\n' });
    await expect(writeLocalConfig(root, 'otro.properties', { x: '2' }, [])).rejects.toMatchObject({ code: 'configNotFound' });
    await expect(writeLocalConfig(root, '../fuera.properties', { x: '2' }, [])).rejects.toMatchObject({ code: 'configNotFound' });
    await expect(writeLocalConfig(root, 'local.properties', { 'mal clave': '2' }, [])).rejects.toMatchObject({ code: 'invalidKey' });
    await expect(writeLocalConfig(root, 'local.properties', { a: 'x'.repeat(3000) }, [])).rejects.toMatchObject({ code: 'badRequest' });
  });

  it('copia el archivo desde la carpeta anterior si en la nueva no existe', async () => {
    const before = await project({ 'local.properties.example': TEMPLATE, 'local.properties': 'ventas.password=s\n' });
    const after = await project({ 'local.properties.example': TEMPLATE });
    const read = await readLocalConfig(after, before);
    expect([read.files[0].exists, read.files[0].copyFrom]).toEqual([false, before]);
    await copyLocalConfig(after, before, 'local.properties');
    expect(await readFile(join(after, 'local.properties'), 'utf8')).toBe('ventas.password=s\n');
    await expect(copyLocalConfig(after, before, 'local.properties')).rejects.toMatchObject({ code: 'badRequest' });
  });
});
