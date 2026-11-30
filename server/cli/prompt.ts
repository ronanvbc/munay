import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

/** Entrada por tubería (sin terminal): se lee entera una vez y se reparte por líneas. */
let pipedLines: Promise<string[]> | null = null;
const readPiped = () =>
  (pipedLines ??= new Promise((resolve) => {
    let data = '';
    stdin.setEncoding('utf8');
    stdin.on('data', (chunk: string) => (data += chunk));
    stdin.on('end', () => resolve(data.split(/\r?\n/)));
  }));

/** Lee una línea sin eco en una terminal; si la entrada viene de una tubería, la toma de ahí. */
export function askHidden(question: string): Promise<string> {
  stdout.write(question);
  if (!stdin.isTTY)
    return readPiped().then((lines) => {
      stdout.write('\n');
      return lines.shift() ?? '';
    });
  return new Promise((resolve, reject) => {
    let value = '';
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    const onData = (key: string) => {
      for (const ch of key) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          stdin.setRawMode(false);
          reject(new Error('Cancelado.'));
          return;
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

/** Lee una línea mostrando lo que se escribe (usuario, nombre). */
export async function askVisible(question: string): Promise<string> {
  if (!stdin.isTTY)
    return readPiped().then((lines) => {
      stdout.write(`${question}\n`);
      return lines.shift() ?? '';
    });
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}
