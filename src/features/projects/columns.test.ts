import { describe, expect, it } from 'vitest';
import { buildColumns } from './columns';

const grupo = (id: string, nombres: string[]) => ({
  id,
  workspace: { states: nombres.map((name, i) => ({ id: `${id}-${i}`, name, color: '#888' })) },
});
const columnas = (...grupos: ReturnType<typeof grupo>[]) => buildColumns(grupos).map((c) => c.name);

describe('columnas del tablero con varios grupos', () => {
  it('junta los estados que se llaman igual, sin importar mayúsculas, espacios ni acentos', () => {
    const cols = buildColumns([grupo('a', ['Por hacer', 'En revisión']), grupo('b', [' por hacer', 'EN REVISION'])]);
    expect(cols.map((c) => c.name)).toEqual(['Por hacer', 'En revisión']);
    expect(cols[1].stateByGroup.get('b')).toBe('b-1');
  });

  it('coloca un estado propio de un grupo detrás del que lo precede en ese grupo', () => {
    expect(columnas(grupo('a', ['Por hacer', 'En progreso', 'Completado']), grupo('b', ['Por hacer', 'Esperando fix', 'Completado']))).toEqual([
      'Por hacer',
      'Esperando fix',
      'En progreso',
      'Completado',
    ]);
  });

  it('no junta dos estados del mismo grupo con el mismo nombre (sus proyectos no desaparecen)', () => {
    const cols = buildColumns([grupo('a', ['Hecho', 'hecho'])]);
    expect(cols).toHaveLength(2);
    expect(cols.map((c) => c.stateByGroup.get('a'))).toEqual(['a-0', 'a-1']);
  });
});
