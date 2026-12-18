import { ARCHIVE, classify, jsonPathOf } from '../format/paths';
import { parseFile, serializeParsed } from './load';
import type { Store, StoredFile } from './store';

export interface MigrationReport {
  converted: string[];
  failed: string[];
}

/**
 * Before 1.39 every record was a Markdown file with a YAML block on top. On launch each one still
 * there becomes its JSON file, and the Markdown file moves, unchanged, to Archive/: nothing is ever
 * thrown away. Safe to stop at any point: the JSON is written and read back before the original
 * moves, and a Markdown file whose JSON already exists is only archived. A file that cannot be read
 * stays where it is, and the loader keeps reading it.
 */
export async function migrateToJson(store: Store, listed?: StoredFile[]): Promise<MigrationReport> {
  const report: MigrationReport = { converted: [], failed: [] };
  const files = listed ?? (await store.list());
  const have = new Set(files.map((f) => f.path));
  for (const f of files) {
    if (!f.path.endsWith('.md') || classify(f.path).type === 'other') continue;
    try {
      const text = await store.readText(f.path);
      if (text == null) continue;
      const target = jsonPathOf(f.path);
      if (!have.has(target)) {
        const parsed = parseFile(f.path, text);
        if (!parsed) continue;
        const json = serializeParsed(parsed);
        // Read back before anything moves: what was written must be what was meant.
        const again = parseFile(target, json);
        if (!again || serializeParsed(again) !== json) throw new Error('The converted file does not read back');
        await store.writeText(target, json);
        report.converted.push(f.path);
      }
      await store.writeText(`${ARCHIVE}/${f.path}`, text);
      await store.remove(f.path);
    } catch {
      report.failed.push(f.path);
    }
  }
  return report;
}
