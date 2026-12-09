import i18next from 'i18next';
import { activeFilters, type FilterKey, type FilterValue } from '../../shared/filters';
import type { Id, ViewFilters } from '../../shared/types';
import { formatOrList } from './format';

/**
 * Textos de los filtros (chips de la barra de filtros y resumen de una vista) en el idioma actual.
 * shared/filters.ts solo dice qué filtra cada uno; aquí se redacta.
 */
export function filterFieldText(key: FilterKey): string {
  const t = i18next.getFixedT(null, 'components');
  switch (key) {
    case 'assignee':
      return t(($) => $.filters.assignee);
    case 'priority':
      return t(($) => $.filters.priority);
    case 'label':
      return t(($) => $.filters.label);
    case 'text':
      return t(($) => $.filters.text);
  }
}

function filterValueText(value: FilterValue, userName: (id: Id) => string | undefined): string {
  const t = i18next.getFixedT(null, 'components');
  const tc = i18next.getFixedT(null, 'common');
  switch (value.kind) {
    case 'mine':
      return t(($) => $.filters.mine);
    case 'unassigned':
      return tc(($) => $.unassigned);
    case 'user':
      return userName(value.userId) ?? tc(($) => $.someone);
    case 'priority':
      return tc(($) => $.priority[value.priority]);
    case 'label':
      return value.name;
    case 'text':
      return t(($) => $.filters.textValue, { text: value.text });
  }
}

/** Varios valores de un mismo filtro: «Asignados a mí o Juan». */
export function filterValuesText(values: FilterValue[], userName: (id: Id) => string | undefined): string {
  return formatOrList(values.map((v) => filterValueText(v, userName)));
}

/** «Responsable: Beto o Carla · Prioridad: Alta», o «Sin filtros». */
export function describeFilters(filters: ViewFilters, userName: (id: Id) => string | undefined): string {
  const t = i18next.getFixedT(null, 'components');
  const parts = activeFilters(filters).map((a) =>
    t(($) => $.filters.summaryItem, { field: filterFieldText(a.key), value: filterValuesText(a.values, userName) }),
  );
  return parts.length ? parts.join(' · ') : t(($) => $.filters.none);
}
