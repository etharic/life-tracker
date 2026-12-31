// An invented journal that ends yesterday and is as many years long as asked, as the app writes it.
//   node tests/sim/journal.mjs <folder> <today> <years>
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const [out, today, years] = process.argv.slice(2);
let seed = 11;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pick = (l) => l[Math.floor(rnd() * l.length)];
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.toISOString().slice(0, 10);
const add = (s, n) => iso(new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5));
const week = (s) => {
  const dow = (new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const th = add(s, 3 - dow);
  return `${th.slice(0, 4)}-W${pad(1 + Math.floor((Date.parse(th) - Date.parse(th.slice(0, 4) + '-01-01')) / 864e5 / 7))}`;
};
const sunday = (s) => add(s, 6 - ((new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7));
const write = (p, v) => {
  const f = join(out, p);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v, null, 2) + '\n');
};

const TITLES = ['Finished the valuation chapter', 'Rainy walk in the park', 'Museum day with friends', 'Cold start, warm coffee',
  'First full run, 6 km', 'Library until closing', 'Saturday market', 'Quiet day, early night', 'Day trip by train', 'Read until 1 am'];
const TEXT = ['Long library day. The chapter finally clicked after lunch, and I walked home the long way.',
  'Called home in the evening. Cooked for the whole floor, the pasta was gone in ten minutes.',
  'Slept badly, so the morning was slow. The afternoon made up for it: sun by the river and nothing to do.'];
const G = { health: ['Dinner before 5 pm', 'In bed by 11 pm', '10,000 steps'], wealth: ['Log every expense', 'No food delivery'],
  wise: ['Read 20 pages', 'One hour deep work'], versatility: ['One new thing', 'Try a new route'] };
const H = { intellectual: ['Reading', 'Chess puzzles'], physical: ['Run 5 km', 'Climbing'], creative: ['Ukulele', 'Sketching'],
  social: ['Museum visit', 'Call a friend'] };
const RULES = ['Swim across the lake', 'Give a talk without notes', 'Run 10 km without stopping'];
const TODO = ['Send two applications', 'Plan the museum visit', 'Call the landlord', 'Buy running shoes', 'Clean up the budget sheet'];

const PDF = (() => {
  const text = 'BT /F 24 Tf 40 100 Td (A pretend ticket) Tj ET';
  const parts = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>>',
    `<</Length ${text.length}>>\nstream\n${text}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let out = '%PDF-1.4\n';
  const at = parts.map((p, i) => { const n = out.length; out += `${i + 1} 0 obj\n${p}\nendobj\n`; return n; });
  const x = out.length;
  return `${out}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`;
})();
const start = `${Number(today.slice(0, 4)) - Number(years || 1)}${today.slice(4, 8)}01`;
const bank = { format: 'journal-v2', type: 'bank' };
const ideas = {};
let n = 0;
for (const [kind, all] of [['goals', G], ['hobbies', H]]) {
  bank[kind] = {};
  for (const [c, l] of Object.entries(all))
    bank[kind][c] = l.map((text) => {
      const id = `${kind[0]}${pad(++n)}`;
      (ideas[c] ??= []).push({ text, bank_id: id });
      return { id, text, added: start };
    });
}
write('bank.json', bank);
write('settings.json', { format: 'journal-v2', day_starts_at_hour: 4, first_use: start, last_backup: today, last_full_backup: today });

const months = {};
const month = (m) => {
  if (months[m]) return months[m];
  const k = Object.keys(months).length;
  const choose = (all) => Object.fromEntries(Object.keys(all).map((c) => [c, ideas[c][Math.floor(k / 2) % ideas[c].length]]));
  return (months[m] = {
    format: 'journal-v2', month: m, goals: choose(G), hobbies: choose(H), priority: 'health', priority_kind: 'build',
    skill: 'creative', weekly_checks: { check_1: 'Travel somewhere', check_2: 'Read a novel', check_3: 'Memory activity' },
    outlook: 'Finish the chapters\nLand two interviews', extreme_thing: { text: RULES[k % 3], done: m < today.slice(0, 7) ? true : null },
    outlook_items: [{ id: `o${m}1`, text: 'Finish the chapters' }, { id: `o${m}2`, text: 'Land two interviews' }], weeks: {},
  });
};
for (let d = start; d <= today; d = add(d, 1)) {
  const now = d === today;
  const w = week(d);
  const home = month(sunday(d).slice(0, 7) > today.slice(0, 7) ? d.slice(0, 7) : sunday(d).slice(0, 7));
  if (!home.weeks[w] && sunday(d) <= add(today, 6)) {
    const over = sunday(d) < today;
    home.weeks[w] = { checks: { check_1: rnd() < 0.7, check_2: rnd() < 0.6, check_3: over && rnd() < 0.7 }, highlight: over ? pick(TITLES) : '',
      priorities: [0, 1, 2].map((i) => ({ id: `p${w}${i}`, text: TODO[(n + i) % 5], ...(i ? { plain: true } : {}) })), started: over || !process.env.FRESH, closed: over };
    n++;
  }
  month(d.slice(0, 7));
  if (now) break;
  const files = d === add(today, -1) && process.env.MEDIA ? readdirSync(process.env.MEDIA).sort() : [];
  if (files.length) mkdirSync(join(out, d.slice(0, 4), d.slice(0, 7), 'media'), { recursive: true });
  for (const f of files) copyFileSync(join(process.env.MEDIA, f), join(out, d.slice(0, 4), d.slice(0, 7), 'media', f));
  // Three days ago there is a document too.
  const doc = d === add(today, -3) ? [{ kind: 'document', file: `media/${d}_09-00-00.pdf`, name: 'Train ticket.pdf', added_at: `${d}T09:00:00` }] : [];
  if (doc.length) write(`${d.slice(0, 4)}/${d.slice(0, 7)}/${doc[0].file}`, PDF);
  const wk = home.weeks[w];
  const done = wk && rnd() < 0.3 ? [wk.priorities[Math.floor(rnd() * 3)]] : [];
  write(`${d.slice(0, 4)}/${d.slice(0, 7)}/${d}.json`, {
    format: 'journal-v2', date: d, title: pick(TITLES), feeling: 3 + Math.floor(rnd() * 7),
    goals: Object.fromEntries(Object.keys(G).map((c) => [c, rnd() < 0.8])), hobbies: Object.fromEntries(Object.keys(H).map((c) => [c, rnd() < 0.6])),
    priorities_done: done.map((p) => p.text), priorities_done_ids: done.map((p) => ({ id: p.id, text: p.text })), time_zone: 'Europe/Berlin',
    ...(doc.length ? { attachments: doc } : {}),
    ...(files.length ? { attachments: files.map((f) => ({ kind: { jpg: 'photo', mov: 'video', m4a: 'audio' }[f.split('.')[1]], file: `media/${f}`, added_at: `${d}T${f.slice(11, 19).replaceAll('-', ':')}`, ...(f.endsWith('m4a') ? { duration: 7.4 } : {}) })) } : {}),
    writing: rnd() < 0.7 ? `${pick(TEXT)}\n\n${pick(TEXT)}` : '',
  });
}
for (const [m, v] of Object.entries(months)) {
  if (m < today.slice(0, 7)) {
    const w = Object.keys(v.weeks)[0];
    v.close = { closed_on: `${m}-28`, keep_priority: true, keep_skill: true, keep_lineup: true };
    v.extreme_incident = { date: `${m}-14`, title: pick(TITLES), mark: 'positive' };
    if (w) Object.assign(v, { highlight: v.weeks[w].highlight, highlight_from_week: w });
  }
  write(`${m.slice(0, 4)}/${m}/month.json`, v);
}
// Health of every day before yesterday, and where the days were spent: home, the library, two trips.
const byMonth = {};
const SPOTS = [[50.1109, 8.6821], [50.1203, 8.6512], [52.52, 13.405], [48.8566, 2.3522]];
let k = 0;
for (let d = start; d < add(today, -1); d = add(d, 1), k++) {
  const m = (byMonth[d.slice(0, 7)] ??= { days: {}, visits: [] });
  if (rnd() < 0.93) m.days[d] = { asleep_minutes: 380 + Math.floor(rnd() * 120), bedtime: `23:${pad(Math.floor(rnd() * 60))}`, wake_time: `07:${pad(Math.floor(rnd() * 60))}`,
    resting_heart_rate: 52 + Math.floor(rnd() * 8), heart_rate_variability_ms: 40 + Math.floor(rnd() * 25), steps: 3000 + Math.floor(rnd() * 9000), exercise_minutes: 5 + Math.floor(rnd() * 60),
    daylight_minutes: 10 + Math.floor(rnd() * 90), ...(k % 7 === 0 ? { weight_kg: 71 + Math.round(rnd() * 20) / 10 } : {}) };
  const s = k % 60 > 56 ? 2 + (Math.floor(k / 60) % 2) : rnd() < 0.6 ? 1 : 0;
  m.visits.push({ place_id: `spot${s}`, latitude: SPOTS[s][0], longitude: SPOTS[s][1], arrived: `${d}T09:10:00+01:00`, left: `${d}T17:20:00+01:00`, time_zone: 'Europe/Berlin' });
}
for (const [m, v] of Object.entries(byMonth)) {
  write(`${m.slice(0, 4)}/${m}/health.json`, { format: 'journal-v2', type: 'health', month: m, days: v.days });
  write(`${m.slice(0, 4)}/${m}/places.json`, { format: 'journal-v2', type: 'places', month: m, visits: v.visits });
}
// Yesterday's is still in the inbox, as the shortcut and the recorder leave it.
const y = add(today, -1);
const line = (label, value, unit) => `day\t${label}\t${y} 00:00:00 +0100\t${y} 23:59:59 +0100\t${value}\t${unit}`;
write(`../Inbox/health-${Date.now()}.txt`, [line('Steps', '9,876', 'count'), line('Exercise Minutes', '41', 'min'),
  `sample\tSleep\t${add(y, -1)} 23:05:00 +0100\t${y} 06:35:00 +0100\tCore\t`].join('\n'));
const sec = (t) => Date.parse(`${y}T${t}:00+01:00`) / 1000;
write('../Inbox/places.jsonl', [{ k: 'visit', a: sec('10:00'), d: sec('12:30'), la: 50.1203, lo: 8.6512, o: 60, z: 'Europe/Berlin' },
  { k: 'visit', a: sec('14:00'), d: sec('16:00'), la: 50.0379, lo: 8.5622, o: 60, z: 'Europe/Berlin' }].map((x) => JSON.stringify(x) + '\n').join(''));
const items = (l, p) => ({ format: 'journal-v2', items: l.map(([title, started, outcome], i) => ({ id: `${p}${i}`, title, started, outcome, added: add(today, -9 - i), ...(outcome === 'open' ? {} : { date: add(today, -5 - i) }) })) });
write('challenges/bucket-list.json', items([['Run a marathon', true, 'open'], ['See the northern lights', false, 'open'], ['Climb a 4,000 m peak', true, 'succeeded']], 'b'));
write('challenges/rejections.json', items([['Ask for a later deadline', true, 'open'], ['Pitch a column', true, 'failed'], ['Ask for a discount', true, 'failed']], 'r'));
write('challenges/experiments.json', items([['No phone for the first hour', true, 'open'], ['Only coffee before noon', true, 'failed']], 'e'));
const last = String(Number(today.slice(0, 4)) - 1);
write(`${last}/year.json`, { format: 'journal-v2', year: last, defining_incident: { text: 'Moved to a new city on my own', source: 'custom' },
  next_misogi: { text: 'Run a marathon', bucket_id: 'b0', confirmed: true, done: null }, reviewed: true, reviewed_on: `${last}-12-25`,
  sealed_note: { path: `media/sealed-${last}.m4a`, sealed_until: `${today.slice(0, 4)}-12-25` } });
if (process.env.SEALED) { mkdirSync(join(out, last, 'media'), { recursive: true }); copyFileSync(process.env.SEALED, join(out, last, 'media', `sealed-${last}.m4a`)); }
console.log(`${years} years from ${start}`);
