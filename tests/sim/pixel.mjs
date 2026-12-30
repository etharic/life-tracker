// A pretend Photo Bridge: the relay and the Pixel in one, on this machine only. Opens what it is sent as the real one
// does, checks every part, and keeps the files in <out>.   node tests/sim/pixel.mjs <out> <journal folder>
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const [out, journal] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const INVITE = '11'.repeat(32);
let key = INVITE;
const items = new Map();
const lines = [];
const log = (t) => (lines.push(t), writeFileSync(join(out, 'log.txt'), lines.join('\n') + '\n'));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const close = (b, k) => {
  const n = randomBytes(12), c = createCipheriv('aes-256-gcm', Buffer.from(k, 'hex'), n);
  return Buffer.concat([n, c.update(b), c.final(), c.getAuthTag()]);
};
const open = (b, k) => {
  const d = createDecipheriv('aes-256-gcm', Buffer.from(k, 'hex'), b.subarray(0, 12));
  d.setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]);
};
const SEGMENT = (1 << 20) + 28;
const body = (b, k) => Buffer.concat(Array.from({ length: Math.ceil(b.length / SEGMENT) }, (_, i) => open(b.subarray(i * SEGMENT, (i + 1) * SEGMENT), k)));

function answer(call, plain) {
  const p = call.p.split('?')[0].split('/').slice(1);
  if (call.p === '/v1/join') { key = JSON.parse(plain).key; return [200, { name: 'Life Tracker', person: 'X', any: false }]; }
  if (call.p === '/v1/health') return [200, {}];
  if (p[1] === 'items' && p.length === 2) {
    const state = /state=(\w+)/.exec(call.p)?.[1];
    return [200, [...items.values()].filter((i) => !state || i.state === state).map(({ id, state }) => ({ id, state }))];
  }
  if (p.length === 3) return items.has(p[2]) ? [200, { id: p[2], state: items.get(p[2]).state }] : [404, { error: 'unknown item' }];
  const about = JSON.parse(call.h.item), n = Number(p[4]);
  let i = items.get(p[2]);
  if (i && i.sha256 !== about.sha256) return [409, { error: 'different content under a known id' }];
  if (!i) items.set(p[2], (i = { ...about, state: 'receiving', parts: [] }));
  if (sha(plain) !== call.h.sha256) return [422, { error: 'chunk checksum does not match' }];
  i.parts[n] = plain;
  const whole = Buffer.concat(i.parts);
  if (i.state === 'receiving' && whole.length === i.size) {
    if (sha(whole) !== i.sha256) return [500, { error: 'whole-file checksum is wrong' }];
    const twice = existsSync(join(out, i.name));
    writeFileSync(join(out, i.name), whole);
    i.state = 'received';
    log(`${twice ? 'TWICE ' : ''}${i.name} ${i.size} bytes, album “${i.album}”, ${i.backlog ? 'older' : 'new'}, ${new Date(i.created).toISOString()}`);
  }
  return [200, { id: i.id, state: i.state }];
}
createServer((q, r) => {
  const parts = [];
  q.on('data', (d) => parts.push(d)).on('end', () => {
    // Google Photos frees everything, and a day goes by on the phone (its app is closed).
    if (q.url === '/day') {
      for (const i of items.values()) if (i.state === 'received') i.state = 'cleared';
      const f = join(journal, '.photos.json'), s = JSON.parse(readFileSync(f, 'utf8'));
      writeFileSync(f, JSON.stringify({ ...s, asked: 0 }));
      log(`a day later, waiting: ${Object.keys(s.items).length}`);
      return r.end(String(items.size));
    }
    try {
      const sealed = Buffer.from(q.headers['x-call'], 'base64');
      let k = key, call;
      try { call = JSON.parse(open(sealed, k)); } catch { k = INVITE; call = JSON.parse(open(sealed, k)); }
      const [code, said] = answer(call, body(Buffer.concat(parts), k));
      if (code !== 200) log(`${call.m} ${call.p}: ${code} ${JSON.stringify(said)}`);
      r.end(close(Buffer.from(JSON.stringify({ code, body: JSON.stringify(said) })), k).toString('base64'));
    } catch (e) { log(`ERROR ${e}`); r.statusCode = 500; r.end(); }
  });
}).listen(8765, '127.0.0.1', () => log('ready'));
