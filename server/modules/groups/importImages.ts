import type { Id, Project } from '../../../shared/types';

/** Quita de los proyectos importados las imágenes que no se pudieron guardar (inválidas o demasiado grandes). */
export function stripImages(projects: Project[], keep: Set<Id>): Project[] {
  const f = (ids: Id[]) => ids.filter((id) => keep.has(id));
  return projects.map((p) => ({
    ...p,
    imageIds: f(p.imageIds),
    activities: p.activities.map((x) => ({ ...x, imageIds: f(x.imageIds) })),
    issues: p.issues.map((x) => ({ ...x, imageIds: f(x.imageIds) })),
    sections: p.sections.map((x) => ({ ...x, imageIds: f(x.imageIds) })),
  }));
}
