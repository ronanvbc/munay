import { describe, expect, it } from 'vitest';
import { EMPTY_FILTERS, activeFilters, assigneeFilterPeople, clearFilter, isFiltered, matchesProject, normalizeFilters } from './filters';
import type { GroupData, Project, User, ViewFilters } from './types';
import { parseViews } from './validate';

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
  workspace: {
    labels: [
      { id: 'l1', name: 'Bug', color: '#ff0000' },
      { id: 'l2', name: 'Mejora', color: '#0000ff' },
    ],
  },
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
    expect(matchesProject(project({ assigneeId: 'u1' }), group, { ...base, assignees: ['yo'] }, 'u1')).toBe(true);
    expect(matchesProject(project({ assigneeId: 'u2' }), group, { ...base, assignees: ['yo'] }, 'u1')).toBe(false);
    expect(matchesProject(project({ assigneeId: null }), group, { ...base, assignees: ['sin'] }, 'u1')).toBe(true);
    expect(matchesProject(project({ assigneeId: 'u2' }), group, { ...base, assignees: ['u2'] }, 'u1')).toBe(true);
  });

  it('varios valores de un filtro: basta con que coincida uno (o)', () => {
    const f: ViewFilters = { ...base, assignees: ['yo', 'u2'] };
    expect(matchesProject(project({ assigneeId: 'u1' }), group, f, 'u1')).toBe(true);
    expect(matchesProject(project({ assigneeId: 'u2' }), group, f, 'u1')).toBe(true);
    expect(matchesProject(project({ assigneeId: 'u3' }), group, f, 'u1')).toBe(false);
    expect(matchesProject(project({ assigneeId: null }), group, f, 'u1')).toBe(false);
    expect(matchesProject(project({ priority: 'baja' }), group, { ...base, priorities: ['alta', 'baja'] }, 'u1')).toBe(true);
    expect(matchesProject(project({ priority: 'media' }), group, { ...base, priorities: ['alta', 'baja'] }, 'u1')).toBe(false);
    expect(matchesProject(project({ labelIds: ['l2'] }), group, { ...base, labels: ['Bug', 'Mejora'] }, 'u1')).toBe(true);
  });

  it('filtros distintos se combinan: tienen que cumplirse todos (y)', () => {
    const f: ViewFilters = { ...base, assignees: ['yo'], priorities: ['alta'] };
    expect(matchesProject(project({ assigneeId: 'u1', priority: 'alta' }), group, f, 'u1')).toBe(true);
    expect(matchesProject(project({ assigneeId: 'u1', priority: 'baja' }), group, f, 'u1')).toBe(false);
  });

  it('prioridad y etiqueta (sin distinguir mayúsculas)', () => {
    expect(matchesProject(project({ priority: 'alta' }), group, { ...base, priorities: ['alta'] }, 'u1')).toBe(true);
    expect(matchesProject(project({ priority: 'baja' }), group, { ...base, priorities: ['alta'] }, 'u1')).toBe(false);
    expect(matchesProject(project({ labelIds: ['l1'] }), group, { ...base, labels: ['bug'] }, 'u1')).toBe(true);
    expect(matchesProject(project({ labelIds: [] }), group, { ...base, labels: ['Bug'] }, 'u1')).toBe(false);
  });

  it('texto busca en nombre y descripción, sin espacios sobrantes', () => {
    expect(matchesProject(project(), group, { ...base, text: '  qa  ' }, 'u1')).toBe(true);
    expect(matchesProject(project(), group, { ...base, text: 'inexistente' }, 'u1')).toBe(false);
  });
});

describe('normalizeFilters', () => {
  it('descarta valores inválidos, vacíos y repetidos, y ordena las listas', () => {
    const raw = { groupId: null, assignees: ['u2', '  ', 'yo', 'u2', 7], priorities: ['urgentísima', 'baja', 'alta'], labels: [' Bug ', ''], text: '  hola  ' };
    expect(normalizeFilters(raw as unknown as ViewFilters)).toEqual({
      groupId: null,
      assignees: ['u2', 'yo'],
      priorities: ['alta', 'baja'],
      labels: ['Bug'],
      text: 'hola',
    });
  });

  it('admite objetos incompletos y nulos', () => {
    expect(normalizeFilters(undefined)).toEqual(EMPTY_FILTERS);
    expect(normalizeFilters({ priorities: ['alta'] })).toEqual({ ...EMPTY_FILTERS, priorities: ['alta'] });
  });

  it('convierte las vistas guardadas antes de la selección múltiple (un valor por filtro)', () => {
    expect(normalizeFilters({ assignee: 'todos', priority: 'todas', label: null, text: '' })).toEqual(EMPTY_FILTERS);
    expect(normalizeFilters({ groupId: 'g1', assignee: 'u2', priority: 'alta', label: 'Bug', text: 'x' })).toEqual({
      groupId: 'g1',
      assignees: ['u2'],
      priorities: ['alta'],
      labels: ['Bug'],
      text: 'x',
    });
    expect(normalizeFilters({ assignee: 'sin', priority: 'inventada', label: '   ' })).toEqual({ ...EMPTY_FILTERS, assignees: ['sin'] });
  });

  it('con el id de quien mira, su propio id pasa a ser «asignados a mí»', () => {
    expect(normalizeFilters({ assignees: ['u1', 'u2'] }, 'u1').assignees).toEqual(['u2', 'yo']);
    expect(normalizeFilters({ assignees: ['u1', 'yo'] }, 'u1').assignees).toEqual(['yo']);
    expect(normalizeFilters({ assignee: 'u1' }, 'u1').assignees).toEqual(['yo']);
    expect(normalizeFilters({ assignees: ['u1'] }).assignees).toEqual(['u1']);
  });
});

describe('filtros activos', () => {
  it('describe cada filtro activo con sus valores, sin texto (la web lo redacta en cada idioma)', () => {
    const f: ViewFilters = { ...base, assignees: ['u2', 'yo'], priorities: ['alta'], labels: ['Bug'], text: 'login' };
    expect(activeFilters(f)).toEqual([
      { key: 'assignee', values: [{ kind: 'mine' }, { kind: 'user', userId: 'u2' }] },
      { key: 'priority', values: [{ kind: 'priority', priority: 'alta' }] },
      { key: 'label', values: [{ kind: 'label', name: 'Bug' }] },
      { key: 'text', values: [{ kind: 'text', text: 'login' }] },
    ]);
    expect(activeFilters({ ...base, assignees: ['sin'] })).toEqual([{ key: 'assignee', values: [{ kind: 'unassigned' }] }]);
    expect(activeFilters(base)).toEqual([]);
  });

  it('quitar un filtro no toca los demás', () => {
    const f: ViewFilters = { ...base, assignees: ['yo'], priorities: ['alta'] };
    expect(clearFilter(f, 'assignee')).toEqual({ ...f, assignees: [] });
    expect(clearFilter(f, 'priority')).toEqual({ ...f, priorities: [] });
  });

  it('isFiltered ignora los valores por defecto', () => {
    expect(isFiltered(EMPTY_FILTERS)).toBe(false);
    expect(isFiltered({ ...EMPTY_FILTERS, text: '   ' })).toBe(false);
    expect(isFiltered({ ...EMPTY_FILTERS, text: 'x' })).toBe(true);
    expect(isFiltered({ ...EMPTY_FILTERS, labels: ['Bug'] })).toBe(true);
  });
});

describe('parseViews (lo que el servidor acepta al guardar vistas)', () => {
  const view = (filters: unknown) => [{ id: 'v1', name: 'Mi vista', layout: 'lista', filters }];

  it('acepta la forma nueva con varios valores por filtro', () => {
    const [v] = parseViews(view({ groupId: null, assignees: ['yo', 'u2'], priorities: ['alta', 'baja'], labels: ['Bug'], text: '' }));
    expect(v.filters).toEqual({ groupId: null, assignees: ['yo', 'u2'], priorities: ['alta', 'baja'], labels: ['Bug'], text: '' });
  });

  it('acepta la forma antigua de una pestaña abierta con la versión anterior', () => {
    expect(parseViews(view({ groupId: null, assignee: 'todos', priority: 'todas', label: null, text: '' }))[0].filters).toEqual(EMPTY_FILTERS);
    expect(parseViews(view({ groupId: null, assignee: 'u2', priority: 'alta', label: 'Bug', text: '' }))[0].filters).toEqual({
      ...EMPTY_FILTERS,
      assignees: ['u2'],
      priorities: ['alta'],
      labels: ['Bug'],
    });
  });

  it('rechaza prioridades inventadas y listas que no son listas', () => {
    expect(() => parseViews(view({ priorities: ['urgentísima'] }))).toThrow();
    expect(() => parseViews(view({ assignees: 'yo' }))).toThrow();
  });
});

describe('assigneeFilterPeople (personas del filtro de responsable)', () => {
  const user = (id: string, name: string, patch: Partial<User> = {}): User => ({ id, username: id, name, isAdmin: false, active: true, ...patch });
  const ronald = user('ronald', 'Ronald', { isAdmin: true });
  const juan = user('juan', 'Juan');
  const ana = user('ana', 'Ana');
  const beto = user('beto', 'Beto', { active: false });
  const users = [ronald, juan, ana, beto];
  const grupo = (memberIds: string[], assignees: (string | null)[] = []) =>
    ({ memberIds, workspace: { projects: assignees.map((assigneeId) => project({ assigneeId })) } }) as unknown as GroupData;
  const names = (list: User[]) => list.map((u) => u.name);

  it('nunca lista a quien busca', () => {
    expect(names(assigneeFilterPeople(users, [grupo(['ronald', 'juan'])], juan))).not.toContain('Juan');
    expect(names(assigneeFilterPeople(users, [grupo(['ronald', 'juan'])], ronald))).not.toContain('Ronald');
  });

  it('un admin ve a todas las personas activas, aunque no sean del grupo que mira', () => {
    // El caso real: el admin mira «General», donde solo está él; Juan y Ana están en otro grupo.
    expect(names(assigneeFilterPeople(users, [grupo(['ronald'])], ronald))).toEqual(['Ana', 'Juan']);
  });

  it('un admin también ve a una persona desactivada si aún es responsable de un proyecto visible', () => {
    expect(names(assigneeFilterPeople(users, [grupo(['ronald'], ['beto'])], ronald))).toEqual(['Ana', 'Beto', 'Juan']);
  });

  it('quien no es admin ve a los miembros de los grupos que mira y a los administradores', () => {
    expect(names(assigneeFilterPeople(users, [grupo(['juan'])], juan))).toEqual(['Ronald']);
    expect(names(assigneeFilterPeople(users, [grupo(['juan', 'ana'])], juan))).toEqual(['Ana', 'Ronald']);
  });
});
