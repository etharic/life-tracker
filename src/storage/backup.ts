import { classify } from '../format/paths';
import type { Store } from './store';

/**
 * Before this version changes anything, every record is copied as it is into a hidden folder beside the journal,
 * once. Photos and recordings are not: the app never rewrites those.
 */
export const BACKUP = '.before-1.47';
const DONE = `${BACKUP}/done`;

export async function backupOnce(store: Store): Promise<void> {
  if (store.exists(DONE)) return;
  const files = (await store.list()).filter((f) => classify(f.path).type !== 'other');
  const BATCH = 8;
  for (let i = 0; i < files.length; i += BATCH) {
    await Promise.all(
      files.slice(i, i + BATCH).map(async ({ path }) => {
        const to = `${BACKUP}/${path}`;
        // Interrupted before: what is there already is the older copy, and stays.
        if (store.exists(to)) return;
        const text = await store.readText(path);
        if (text != null) await store.writeText(to, text);
      }),
    );
  }
  await store.writeText(DONE, `${files.length} files\n`);
}
