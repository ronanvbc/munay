import type { GroupData } from '../../shared/types';

/** Inicial del grupo sobre su color. */
export function GroupBadge({ group, size = 18 }: { group: Pick<GroupData, 'name' | 'color'>; size?: number }) {
  return (
    <span className="group-badge" style={{ background: group.color, width: size, height: size, fontSize: size * 0.55 }} aria-hidden>
      {group.name[0]?.toUpperCase()}
    </span>
  );
}
