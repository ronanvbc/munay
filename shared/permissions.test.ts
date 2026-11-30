import { describe, expect, it } from 'vitest';
import { CAPABILITIES, can, capabilitiesFor, explainCapability, roleOf } from './permissions';

const admin = { id: 'a1', isAdmin: true };
const member = { id: 'm1', isAdmin: false };
const other = { id: 'm2', isAdmin: false };

describe('roles', () => {
  it('clasifica actores', () => {
    expect(roleOf(admin)).toBe('admin');
    expect(roleOf(member)).toBe('member');
    expect(roleOf(null)).toBeNull();
  });
});

describe('capacidades de administración', () => {
  it('solo el administrador entra en Administración y gestiona cuentas', () => {
    expect(can(admin, 'admin.console')).toBe(true);
    expect(can(admin, 'user.manage')).toBe(true);
    expect(can(admin, 'group.delete')).toBe(true);
    expect(can(member, 'admin.console')).toBe(false);
    expect(can(member, 'user.manage')).toBe(false);
    expect(can(null, 'admin.console')).toBe(false);
  });

  it('un administrador no necesita pertenecer al grupo para lo de alcance de grupo', () => {
    expect(can(admin, 'project.create', { isMember: false })).toBe(true);
    expect(can(member, 'project.create', { isMember: false })).toBe(false);
  });
});

describe('trabajo dentro del grupo', () => {
  it('un miembro crea y borra trabajo del grupo', () => {
    expect(can(member, 'project.create')).toBe(true);
    expect(can(member, 'issue.create')).toBe(true);
    expect(can(member, 'issue.delete')).toBe(true);
    expect(can(member, 'image.upload')).toBe(true);
  });

  it('sin sesión no se puede nada', () => {
    expect(can(undefined, 'issue.create')).toBe(false);
  });
});

describe('comentarios: autor o administrador', () => {
  it('el autor borra el suyo, otro miembro no, el administrador sí', () => {
    expect(can(member, 'comment.delete', { ownerId: member.id })).toBe(true);
    expect(can(member, 'comment.delete', { ownerId: other.id })).toBe(false);
    expect(can(other, 'comment.delete', { ownerId: member.id })).toBe(false);
    expect(can(admin, 'comment.delete', { ownerId: member.id })).toBe(true);
  });

  it('sin autor identificado, el miembro no pasa', () => {
    expect(can(member, 'comment.delete')).toBe(false);
    // Proyectos: solo quien lo creó o un administrador.
    expect(can(member, 'project.delete', { ownerId: member.id })).toBe(true);
    expect(can(member, 'project.delete', { ownerId: other.id })).toBe(false);
    expect(can(member, 'project.delete', { ownerId: null })).toBe(false);
    expect(can(admin, 'project.delete', { ownerId: other.id })).toBe(true);
  });
});

describe('resumen para la interfaz', () => {
  it('enumera lo que puede hacer cada rol', () => {
    expect(capabilitiesFor(admin)).toContain('admin.console');
    expect(capabilitiesFor(member)).not.toContain('admin.console');
    expect(capabilitiesFor(member)).toContain('issue.create');
    expect(capabilitiesFor(null)).toEqual([]);
  });

  it('explica los rechazos en castellano', () => {
    expect(explainCapability('admin.console')).toContain('ser administrador');
    expect(explainCapability('comment.delete')).toContain('autor');
    expect(Object.keys(CAPABILITIES).length).toBeGreaterThan(10);
  });
});
