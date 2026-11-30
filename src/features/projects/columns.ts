import type { GroupData, Id } from '../../../shared/types';

/** Una columna del tablero. Con varios grupos, los estados que se llaman igual comparten columna. */
export interface Column {
  key: string;
  name: string;
  color: string;
  /** Estado que corresponde a esta columna en cada grupo (grupo → estado). */
  stateByGroup: Map<Id, Id>;
}

/** «En progreso», «en progreso » y «En Progreso» son la misma columna; los acentos también se ignoran. */
const columnKey = (name: string) => name.trim().toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '');

/** Un estado que solo tiene un grupo se coloca detrás del estado que lo precede en ese grupo. */
export function buildColumns(groups: { id: Id; workspace: Pick<GroupData['workspace'], 'states'> }[]): Column[] {
  const columns: Column[] = [];
  for (const group of groups) {
    let previous = -1;
    for (const state of group.workspace.states) {
      let key = columnKey(state.name);
      // Dos estados del mismo grupo con el mismo nombre no se juntan: cada uno tiene su columna.
      if (columns.some((c) => c.key === key && c.stateByGroup.has(group.id))) key = `${key}#${state.id}`;
      let index = columns.findIndex((c) => c.key === key);
      if (index < 0) {
        index = previous + 1;
        columns.splice(index, 0, { key, name: state.name, color: state.color, stateByGroup: new Map() });
      }
      columns[index].stateByGroup.set(group.id, state.id);
      previous = index;
    }
  }
  return columns;
}
