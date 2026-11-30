import { isFiltered, matchesProject } from '../../../shared/filters';
import type { GroupData, SavedView, ViewFilters } from '../../../shared/types';
import { Board } from './Board';
import { ProjectList } from './ProjectList';
import { useStore } from '../../lib/store';

/** Tablero (uno o varios grupos) o lista agrupada por grupo y estado. */
export function ProjectsArea({ groups, filters, layout }: { groups: GroupData[]; filters: ViewFilters; layout: SavedView['layout'] }) {
  const { me } = useStore();
  const sections = groups.map((group) => ({ group, projects: group.workspace.projects.filter((p) => matchesProject(p, group, filters, me.id)) }));
  if (layout === 'tablero') return <Board sections={sections} filtered={isFiltered(filters)} />;
  return <ProjectList sections={sections} showGroup={groups.length > 1} />;
}
