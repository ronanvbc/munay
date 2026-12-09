import { describe, expect, it } from 'vitest';
import { agentUrlProblem, normalizeAgentUrl } from './url';

describe('dirección del proveedor de IA', () => {
  it('acepta las direcciones habituales y quita la barra final', () => {
    expect(agentUrlProblem('https://api.openai.com/v1', true)).toBeNull();
    expect(agentUrlProblem('http://localhost:11434/v1/', false)).toBeNull();
    expect(normalizeAgentUrl(' http://localhost:11434/v1/ ')).toBe('http://localhost:11434/v1');
  });

  it('con clave exige https, salvo hacia este mismo equipo', () => {
    expect(agentUrlProblem('http://ia.ejemplo.com/v1', true)).toBe('insecure');
    expect(agentUrlProblem('http://ia.ejemplo.com/v1', false)).toBeNull();
    expect(agentUrlProblem('http://127.0.0.1:1234/v1', true)).toBeNull();
    expect(agentUrlProblem('http://[::1]:1234/v1', true)).toBeNull();
  });

  it('rechaza lo que no es una dirección http(s) limpia', () => {
    for (const bad of [
      '',
      'localhost:11434',
      'ftp://x/v1',
      'file:///etc/passwd',
      'https://user:pass@x.com/v1',
      'https://x.com/v1?k=1',
      'https://x.com/#a',
      `https://x.com/${'a'.repeat(600)}`,
    ])
      expect(agentUrlProblem(bad, false), bad).toBe('invalid');
  });
});
