import type { AppContext } from './context';

/** An upload is kept this long even if unreferenced: the user may be about to attach it. */
const ORPHAN_GRACE_MS = 24 * 3600_000;

/**
 * Purges expired sessions, old read notifications and images nothing points to any more.
 * An image survives if its id appears anywhere in the stored workspace (attachment lists,
 * inline `(img:…)`, templates, history), whatever the id format — older files may not use
 * UUIDs. Errs on keeping. (La base, además, nunca borra lo que usa un proyecto eliminado.)
 */
export function createMaintenance({ repo, limiter, opts }: AppContext) {
  return async function maintenance(now = Date.now(), o: { orphanImages?: boolean } = {}) {
    const purged = await repo.purge(now);
    let images = 0;
    if (o.orphanImages ?? opts.purgeOrphanImages === true)
      for (const g of await repo.groups()) {
        const json = JSON.stringify(await repo.workspace(g.id));
        images += await repo.deleteImagesExcept(g.id, (id) => json.includes(id), now - ORPHAN_GRACE_MS);
        images += await repo.deleteAttachmentsExcept(g.id, (id) => json.includes(id), now - ORPHAN_GRACE_MS);
      }
    limiter.prune(now, true);
    return { ...purged, images };
  };
}
