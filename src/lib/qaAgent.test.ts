import { describe, expect, it } from 'vitest';
import { agentCommand } from './qaAgent';

describe('comando para abrir el agente', () => {
  it('apunta a Descargas con la sintaxis de cada sistema y añade el puerto solo si no es el de siempre', () => {
    expect(agentCommand(true, 'https://munay.ejemplo.com', 47821)).toBe('node "$HOME\\Downloads\\munay-qa.mjs" --munay https://munay.ejemplo.com');
    expect(agentCommand(false, 'http://localhost:5173', 50000)).toBe('node ~/Downloads/munay-qa.mjs --munay http://localhost:5173 --puerto 50000');
  });
});
