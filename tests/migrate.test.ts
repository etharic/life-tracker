import { migrateToJson } from '../src/storage/migrate';
import type { Store, StoredFile } from '../src/storage/store';
import { parseDay } from '../src/format/day';

jest.mock('expo-file-system', () => ({ File: class {}, Paths: {} }));

function memoryStore(files: Record<string, string>, failWrites: string[] = []): Store & { files: Map<string, string> } {
  const disk = new Map(Object.entries(files));
  return {
    files: disk,
    list: async () => [...disk.keys()].map((path): StoredFile => ({ path, modified: 0, size: disk.get(path)!.length })),
    readText: async (p) => disk.get(p) ?? null,
    writeText: async (p, t) => {
      if (failWrites.includes(p)) throw new Error('disk full');
      disk.set(p, t);
    },
    readBase64: async () => null,
    writeBase64: async () => {},
    importFile: async () => {},
    remove: async (p) => void disk.delete(p),
    exists: (p) => disk.has(p),
    uri: (p) => p,
    md5: async () => null,
  };
}

const DAY_MD =
  '---\nformat: journal-v1\ndate: 2026-11-19\ntitle: Best day ever\nfeeling: 8\nmood_v2: calm\n---\nWent swimming.\n\n![photo](media/2026-11-19-1.jpg)\n[video](media/2026-11-19-2.mov)\n';

describe('converting the Markdown files to JSON', () => {
  it('writes the JSON, keeps every field, and moves the Markdown untouched to Archive', async () => {
    const store = memoryStore({
      '2026/2026-11/2026-11-19.md': DAY_MD,
      '2026/2026-11/media/2026-11-19-1.jpg': 'jpeg',
      'README.txt': 'readme',
    });
    const report = await migrateToJson(store);
    expect(report).toEqual({ converted: ['2026/2026-11/2026-11-19.md'], failed: [] });
    const json = store.files.get('2026/2026-11/2026-11-19.json')!;
    expect(JSON.parse(json)).toMatchObject({
      format: 'journal-v2',
      title: 'Best day ever',
      feeling: 8,
      mood_v2: 'calm',
      text: 'Went swimming.',
      attachments: [
        { kind: 'photo', file: 'media/2026-11-19-1.jpg' },
        { kind: 'video', file: 'media/2026-11-19-2.mov' },
      ],
    });
    expect(parseDay(json, 'x')).toEqual(parseDay(DAY_MD, 'x'));
    expect(store.files.has('2026/2026-11/2026-11-19.md')).toBe(false);
    expect(store.files.get('Archive/markdown-before-1.39/2026/2026-11/2026-11-19.md')).toBe(DAY_MD);
    // Media and other files are not touched.
    expect(store.files.get('2026/2026-11/media/2026-11-19-1.jpg')).toBe('jpeg');
    expect(store.files.get('README.txt')).toBe('readme');
    // Running again changes nothing.
    const before = new Map(store.files);
    expect(await migrateToJson(store)).toEqual({ converted: [], failed: [] });
    expect(store.files).toEqual(before);
  });

  it('leaves a file in place when its JSON cannot be written, so nothing is lost', async () => {
    const store = memoryStore({ '2026/2026-11/2026-11-19.md': DAY_MD }, ['2026/2026-11/2026-11-19.json']);
    const report = await migrateToJson(store);
    expect(report.failed).toEqual(['2026/2026-11/2026-11-19.md']);
    expect(store.files.get('2026/2026-11/2026-11-19.md')).toBe(DAY_MD);
  });

  it('after an interrupted run (JSON written, Markdown still there) only archives the Markdown', async () => {
    const json = '{\n  "format": "journal-v2",\n  "date": "2026-11-19",\n  "title": "Newer"\n}\n';
    const store = memoryStore({ '2026/2026-11/2026-11-19.md': DAY_MD, '2026/2026-11/2026-11-19.json': json });
    await migrateToJson(store);
    expect(store.files.get('2026/2026-11/2026-11-19.json')).toBe(json);
    expect(store.files.has('2026/2026-11/2026-11-19.md')).toBe(false);
  });
});
