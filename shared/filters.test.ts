import { describe, expect, it } from 'vitest';
import { EMPTY_FILTERS, activeFilters, clearFilter, isFiltered, matchesProject, normalizeFilters } from './filters';
import type { GroupData, Project, ViewFilters } from './types';

function project(patch: Partial<Project> = {}): Project {
  return {
    id: 'p1',
    name: 'Plan de pruebas',
    stateId: 's1',
    description: 'Caso de prueba QA',
    imageIds: [],
    assigneeId: null,
    priority: 'media',
    labelIds: [],
    activities: [],
    issues: [],
    sections: [],
    comments: [],
    createdAt: 0,
    updatedAt: 0,
    ...patch,
  };
}

const group = {
  id: 'g1',
  name: 'Grupo',
  memberIds: ['u1', 'u2'],
  workspace: { labels: [{ id: 'l1', name: 'Bug', color: '#ff0000' }] },
} as unknown as GroupData;

const base: ViewFilters = { ...EMPTY_FILTERS, groupId: 'g1' };

describe('matchesProject', () => {
  it('sin filtros deja pasar todo', () => {
    expect(matchesProject(project(), group, base, 'u1')).toBe(true);
  });

  it('descarta otro grupo', () => {
    expect(matchesProject(project(), group, { ...base, groupId: 'otro' }, 'u1')).toBe(false);
  });

  it('responsable: yo, sin responsable y una persona concreta', () => {
    expect(matchesProject(project({ assigneeId: 'u1' }), group, { ...base, assignee: 'yo' }, 'u1')).toBe(true);
    expect(matchesProject(project({ assigneeId: 'u2' }), group, { ...base, assignee: 'yo' }, 'u1')).toBe(false);
    expect(matchesProject(project({ assigneeId: null }), group, { ...base, assignee: 'sin' }, 'u1')).toBe(true);
    expect(matchesProject(project({ assigneeId: 'u2' }), group, { ...base, assignee: 'u2' }, 'u1')).toBe(true);
  });

  it('prioridad y etiqueta (sin distinguir mayúsculas)', () => {
    expect(matchesProject(project({ priority: 'alta' }), group, { ...base, priority: 'alta' }, 'u1')).toBe(true);
    expect(matchesProject(project({ priority: 'baja' }), group, { ...base, priority: 'alta' }, 'u1')).toBe(false);
    expect(matchesProject(project({ labelIds: ['l1'] }), group, { ...base, label: 'bug' }, 'u1')).toBe(true);
    expect(matchesProject(project({ labelIds: [] }), group, { ...base, label: 'Bug' }, 'u1')).toBe(false);
  });

  it('texto busca en nombre y descripción, sin espacios sobrantes', () => {
    expect(matchesProject(project(), group, { ...base, text: '  qa  ' }, 'u1')).toBe(true);
    expect(matchesProject(project(), group, { ...base, text: 'inexistente' }, 'u1')).toBe(false);
  });
});

describe('normalizeFilters', () => {
  it('convierte valores inválidos en "sin filtro"', () => {
    const raw = { groupId: null, assignee: '   ', priority: 'urgentísima', label: '  ', text: '  hola  ' } as unknown as ViewFilters;
    expect(normalizeFilters(raw)).toEqual({ groupId: null, assignee: 'todos', priority: 'todas', label: null, text: 'hola' });
  });

  it('admite objetos incompletos y nulos', () => {
    expect(normalizeFilters(undefined)).toEqual(EMPTY_FILTERS);
    expect(normalizeFilters({ priority: 'alta' })).toEqual({ ...EMPTY_FILTERS, priority: 'alta' });
  });
});

describe('chips de filtros activos', () => {
  it('describe cada filtro activo con datos, sin texto (la web lo redacta en cada idioma)', () => {
    const f: ViewFilters = { ...base, assignee: 'u2', priority: 'alta', label: 'Bug', text: 'login' };
    expect(activeFilters(f)).toEqual([
      { key: 'assignee', value: { kind: 'user', userId: 'u2' } },
      { key: 'priority', value: { kind: 'priority', priority: 'alta' } },
      { key: 'label', value: { kind: 'label', name: 'Bug' } },
      { key: 'text', value: { kind: 'text', text: 'login' } },
    ]);
    expect(activeFilters({ ...base, assignee: 'yo' })).toEqual([{ key: 'assignee', value: { kind: 'mine' } }]);
    expect(activeFilters({ ...base, assignee: 'sin' })).toEqual([{ key: 'assignee', value: { kind: 'unassigned' } }]);
    expect(activeFilters(base)).toEqual([]);
  });

  it('quitar un filtro no toca los demás', () => {
    const f: ViewFilters = { ...base, assignee: 'yo', priority: 'alta' };
    expect(clearFilter(f, 'assignee')).toEqual({ ...f, assignee: 'todos' });
    expect(clearFilter(f, 'priority')).toEqual({ ...f, priority: 'todas' });
  });

  it('isFiltered ignora los valores por defecto', () => {
    expect(isFiltered(EMPTY_FILTERS)).toBe(false);
    expect(isFiltered({ ...EMPTY_FILTERS, text: '   ' })).toBe(false);
    expect(isFiltered({ ...EMPTY_FILTERS, text: 'x' })).toBe(true);
  });
});
