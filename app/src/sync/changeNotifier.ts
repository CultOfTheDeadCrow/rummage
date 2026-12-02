import type { Repositories } from '../data/repositories';

// Which writes count as local progress (SYNC-08): the ones a person makes. The repositories handed
// to screens are decorated so these four notify after they resolve. Sync's own readForSync and
// applyRemoteSet, sync state, Hide found and the current pile are never decorated, so applying a
// pull cannot schedule a push (T-06-21).

type Listener = () => void;
const listeners = new Set<Listener>();

/** Calls `cb` after every local progress write. Returns the unsubscribe. */
export function subscribeLocalChanges(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function notify(): void {
  for (const cb of [...listeners]) {
    try {
      cb();
    } catch {
      // A subscriber failing must never fail the write that was already stored.
    }
  }
}

/** Wraps an async method so a resolved call notifies; a rejection passes through silently. */
function notifying<Args extends unknown[], R>(
  fn: (...args: Args) => Promise<R>,
): (...args: Args) => Promise<R> {
  return async (...args) => {
    const result = await fn(...args);
    notify();
    return result;
  };
}

/** The same repositories, but progress.applyChange, progress.setFound, sets.addSet and sets.removeSet notify. */
export function withChangeNotifier(repos: Repositories): Repositories {
  return {
    ...repos,
    sets: {
      ...repos.sets,
      addSet: notifying(repos.sets.addSet.bind(repos.sets)),
      removeSet: notifying(repos.sets.removeSet.bind(repos.sets)),
    },
    progress: {
      ...repos.progress,
      applyChange: notifying(repos.progress.applyChange.bind(repos.progress)),
      setFound: notifying(repos.progress.setFound.bind(repos.progress)),
    },
  };
}
