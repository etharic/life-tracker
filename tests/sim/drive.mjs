// A pretend Google Drive, on this machine only: the few requests the copy makes (src/sync/api.ts), with the rules
// Google has for them. Also what a test does behind the app's back: empties it, or takes the whole journal away.
//   node tests/sim/drive.mjs <out> <the app's data folder>
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const [out, data] = process.argv.slice(2);
const journal = join(data, 'Documents/Journal');
mkdirSync(out, { recursive: true });
const files = new Map();
const lines = [];
const log = (t) => (lines.push(t), writeFileSync(join(out, 'log.txt'), lines.join('\n') + '\n'));
const md5 = (b) => createHash('md5').update(b).digest('hex');
let n = 0, asked = {};
const last = (f) => f.versions.at(-1);
const about = (f) => ({ id: f.id, name: f.name, md5Checksum: f.versions.length ? md5(last(f)) : undefined, createdTime: f.made, trashed: f.trashed, appProperties: f.appProperties });
const make = (b) => {
  if (files.has(b.id)) return [409, { error: 'A file already exists with the provided ID.' }];
  if (!/^made-/.test(b.id)) return [400, { error: 'The provided file ID is not usable.' }];
  for (const p of b.parents ?? []) if (!files.has(p)) return [404, { error: `File not found: ${p}.` }];
  files.set(b.id, { ...b, versions: [], made: new Date().toISOString(), trashed: false });
  return [200, { id: b.id }];
};
/** Every file a person would miss, with what is in it. */
const all = (root) => readdirSync(root, { recursive: true }).map(String).filter((p) => statSync(join(root, p)).isFile() && !p.split('/').some((x) => x.startsWith('.')));

function drive(method, url, body) {
  const p = url.pathname.replace(/^\/(upload\/)?drive\/v3\/files\/?/, '').split('/'), q = url.searchParams;
  const json = () => JSON.parse(body.toString() || '{}');
  if (p[0] === 'generateIds') return [200, { ids: Array.from({ length: Number(q.get('count')) }, () => `made-${++n}`) }];
  if (!p[0] && method === 'POST') return make(json());
  if (!p[0]) {
    const m = /^trashed = false and appProperties has \{ key='(\w+)' and value='(\w+)' \}$/.exec(q.get('q'));
    if (!m) return [400, { error: `Invalid query ${q.get('q')}` }];
    const found = [...files.values()].filter((f) => !f.trashed && f.appProperties?.[m[1]] === m[2]), from = Number(q.get('pageToken') ?? 0);
    return [200, { files: found.slice(from, from + 7).map(about), ...(found.length > from + 7 ? { nextPageToken: String(from + 7) } : {}) }];
  }
  const f = files.get(p[0]);
  if (!f) return [404, { error: `File not found: ${p[0]}.` }];
  if (p[1] === 'copy') { const r = make(json()); if (r[0] === 200) files.get(r[1].id).versions = [last(f)]; return r; }
  if (p[1] === 'revisions') return p[2] ? [200, f.versions[Number(p[2])]] : [200, { revisions: f.versions.map((_, i) => ({ id: String(i), modifiedTime: new Date(Date.parse(f.made) + i * 1000).toISOString() })) }];
  if (method === 'PATCH' && url.pathname.startsWith('/upload/')) { f.versions.push(body); return [200, about(f)]; }
  if (method === 'PATCH') { Object.assign(f, json()); return [200, { id: f.id }]; }
  return [200, last(f)];
}
/** The same bytes, or the same record with only empty fields added. */
const same = (a, b) => {
  if (a.equals(b)) return true;
  try {
    const [x, y] = [JSON.parse(a), JSON.parse(b)];
    return Object.keys({ ...x, ...y }).every((k) => JSON.stringify(x[k] ?? '') === JSON.stringify(y[k] ?? '') || (!(k in x) && !y[k]?.length));
  } catch {
    return false;
  }
};
function behind(what) {
  if (what === 'state') { const a = asked; asked = {}; return { files: [...files.values()].filter((f) => !f.trashed && f.versions.length).length, requests: a }; }
  if (what === 'names') return [...files.values()].filter((f) => !f.trashed).map((f) => `${f.name} ${f.versions.length ? last(f).length : ''}`).sort();
  if (what === 'empty') { files.clear(); log('emptied'); return {}; }
  if (what === 'wipe') {
    rmSync(join(out, 'kept'), { recursive: true, force: true });
    cpSync(journal, join(out, 'kept'), { recursive: true });
    for (const d of ['Documents', 'Library/Application Support', 'Library/Caches']) if (existsSync(join(data, d))) for (const x of readdirSync(join(data, d))) rmSync(join(data, d, x), { recursive: true, force: true });
    log('the phone is empty'); return {};
  }
  if (what === 'compare') {
    const was = all(join(out, 'kept')), is = new Set(all(journal)), missing = [], other = [];
    for (const p of was) {
      // Photos, videos and recordings live in Google Photos, not here.
      if (/\/media\/.*\.(jpg|mov|m4a)$/.test(p) && !/sealed-/.test(p)) continue;
      if (!is.has(p)) missing.push(p);
      else if (!same(readFileSync(join(out, 'kept', p)), readFileSync(join(journal, p)))) other.push(p);
    }
    const r = { files: was.length, missing, other };
    for (const p of other) log(`${p}\nCOPY ${readFileSync(join(out, 'kept', p), 'utf8')}\nPHONE ${readFileSync(join(journal, p), 'utf8')}`); log(JSON.stringify(r)); return r;
  }
  return { error: what };
}
createServer((q, r) => {
  const parts = [];
  q.on('data', (d) => parts.push(d)).on('end', () => {
    const url = new URL(q.url, 'http://x');
    const send = (code, said) => { r.statusCode = code; r.end(Buffer.isBuffer(said) ? said : JSON.stringify(said)); };
    try {
      if (url.pathname.startsWith('/behind/')) return send(200, behind(url.pathname.slice(8)));
      if (q.headers.authorization !== 'Bearer test') return send(401, { error: 'no token' });
      const kind = `${q.method} ${url.pathname.replace(/made-\d+/g, 'ID')}`; asked[kind] = (asked[kind] ?? 0) + 1;
      const [code, said] = drive(q.method, url, Buffer.concat(parts));
      if (code !== 200) log(`${q.method} ${q.url}: ${code} ${JSON.stringify(said)}`);
      send(code, said ?? '');
    } catch (e) { log(`ERROR ${q.method} ${q.url} ${e.stack}`); send(500, { error: String(e) }); }
  });
}).listen(8766, '127.0.0.1', () => log('ready'));
