/**
 * The embedded build keeps everything in folders of its own: Library/Application Support/LifeTracker for the journal and
 * Library/Caches/LifeTracker for what can be rebuilt. The carrying app's Documents folder holds its database.
 */
import { Directory, Paths as Real } from 'expo-file-system';

export * from 'expo-file-system';

const own = (parent: Directory, ...names: string[]): Directory => {
  const d = new Directory(parent, ...names);
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
};

export class Paths extends Real {
  static get document(): Directory {
    return own(Real.document.parentDirectory, 'Library', 'Application Support', 'LifeTracker');
  }
  static get cache(): Directory {
    return own(Real.cache, 'LifeTracker');
  }
  /** Where expo-audio itself writes a recording in progress: it always uses the carrying app's Documents. */
  static get recordings(): Directory {
    return Real.document;
  }
}
