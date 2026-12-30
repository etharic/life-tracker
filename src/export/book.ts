import {
  addDays,
  dayNumber,
  daysInMonth,
  formatWeekRange,
  monthDates,
  monthName,
  monthOf,
  monthOfWeek,
  MONTHS,
  weekDates,
  weekdayName,
  weekIndexInMonth,
  weekOf,
} from '../domain/dates';
import type { BookNote } from '../domain/book-rules';
import { feeling, FEELINGS } from '../domain/feelings';
import { averageOf, METRIC_KEYS, METRICS, sumsOf, type HealthMonth } from '../domain/health';
import { misogiOf, NAMES } from '../domain/names';
import { ringStat } from '../domain/progress';
import { wordCount } from '../domain/stats';
import {
  CATEGORY_LABEL,
  CHECK_KEYS,
  formatHours,
  GOAL_CATEGORIES,
  HOBBY_CATEGORIES,
  hobbyHours,
  type Achievement,
  type ChallengeItem,
  type DayEntry,
  type ISODate,
  type MediaRef,
  type MonthId,
  type MonthRecord,
  type NextMisogi,
  type WeekId,
  type YearRecord,
} from '../domain/types';
import { googleLink, googleName } from '../photos/names';

/** Paper has the entries and the data; the digital page has the small pictures as well, and plays the originals. */
export type Edition = 'print' | 'digital';

export interface BookInput {
  year: string;
  /** Whose year it is, above the year's own name. */
  title: string;
  today: ISODate;
  days: Record<ISODate, DayEntry | undefined>;
  /** Also next January, which the year's last week can belong to. */
  months: Record<MonthId, MonthRecord | undefined>;
  yearRec: YearRecord | undefined;
  /** The note to whoever reads this later. */
  note: string;
  /** The misogi set for this year (stored in last year's file). */
  misogi?: NextMisogi | null;
  /** The voice note sealed a year ago, when this book may speak of it (see bookNote). */
  openedNote?: BookNote | null;
  achievements?: Achievement[];
  finished?: ChallengeItem[];
  health: HealthMonth;
  placesOf: (d: ISODate) => { lat: number; lon: number; at: string }[];
}
/** The small picture of a photo or video, as a data URI. */
export type Thumb = (owner: string, m: MediaRef) => string | undefined;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const para = (s: string) =>
  `<p>${esc(s.trim())
    .replace(/\n{2,}/g, '</p><p>')
    .replace(/\n/g, '<br>')}</p>`;
const n = (x: number) => String(x).replace(/\B(?=(\d{3})+$)/g, ',');
const swatch = (score: number | null | undefined) => {
  const f = feeling(score);
  return f ? `<i class="sw" style="background:${f.color}"></i>` : '';
};
const fact = (label: string, value: string) => `<div class="fact"><b>${esc(value)}</b><span>${esc(label)}</span></div>`;
const list = (items: string[]) => (items.length ? `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : '');

/** How a stretch of days was: the same few numbers for a year, a quarter and a month. */
function facts(input: BookInput, dates: ISODate[]): string {
  const days = dates.flatMap((d) => input.days[d] ?? []);
  const felt = days.filter((d) => d.feeling != null);
  const words = days.reduce((k, d) => k + wordCount(d.writing), 0);
  const past = dates.filter((d) => d <= input.today).length;
  const goals = days.reduce((k, d) => k + GOAL_CATEGORIES.filter((c) => d.goals[c]).length, 0);
  const hours = days.reduce((k, d) => k + HOBBY_CATEGORIES.reduce((h, c) => h + hobbyHours(d, c), 0), 0);
  const avg = felt.length ? felt.reduce((k, d) => k + d.feeling!, 0) / felt.length : null;
  return `<div class="facts">${[
    avg == null ? '' : fact(`${feeling(Math.round(avg))!.name} on average`, avg.toFixed(1)),
    past ? fact('of the daily goals kept', `${Math.round((goals / (past * 4)) * 100)}%`) : '',
    hours ? fact('on hobbies', formatHours(hours)) : '',
    words ? fact(words === 1 ? 'word written' : 'words written', n(words)) : '',
  ].join('')}</div>`;
}

/** The days with the highest and the lowest feeling, by their titles. */
function edges(input: BookInput, dates: ISODate[]): string {
  const felt = dates.flatMap((d) => input.days[d] ?? []).filter((d) => d.feeling != null && d.title.trim());
  if (felt.length < 2) return '';
  const best = felt.reduce((a, b) => (b.feeling! > a.feeling! ? b : a));
  const low = felt.reduce((a, b) => (b.feeling! < a.feeling! ? b : a));
  if (best.feeling === low.feeling) return '';
  const say = (d: DayEntry) =>
    `${swatch(d.feeling)}${esc(d.title)} <span class="k">${dayNumber(d.date)} ${monthName(monthOf(d.date))}</span>`;
  return `<h4>Highest and lowest</h4>${list([say(best), say(low)])}`;
}

function feelingsYear(input: BookInput): string {
  let grid = `<table class="grid"><tr><td></td>${MONTHS.map((m) => `<th>${m[0]}</th>`).join('')}</tr>`;
  for (let d = 1; d <= 31; d++) {
    grid += `<tr><td class="n">${d % 5 === 1 ? d : ''}</td>`;
    for (let m = 1; m <= 12; m++) {
      const month = `${input.year}-${String(m).padStart(2, '0')}`;
      const f = d <= daysInMonth(month) ? feeling(input.days[`${month}-${String(d).padStart(2, '0')}`]?.feeling) : null;
      grid +=
        d > daysInMonth(month)
          ? '<td></td>'
          : f
            ? `<td><div class="c" style="background:${f.color}"></div></td>`
            : '<td><div class="c e"></div></td>';
    }
    grid += '</tr>';
  }
  return `${grid}</table><div class="legend">${FEELINGS.map((f) => `<span>${swatch(f.score)}${f.score} ${esc(f.name)}</span>`).join('')}</div>`;
}

function cover(input: BookInput, digital: boolean, thumb?: Thumb): string {
  const { year, yearRec } = input;
  const whose = esc(input.title);
  const name = yearRec?.name.trim();
  const m = input.misogi;
  const o = input.openedNote;
  return `<section class="cover">${name ? `<div class="whose">${whose}</div><h1>${esc(name)}</h1>` : `<h1>${whose}</h1>`}
${yearRec?.defining ? `<div class="line"><h4>${NAMES.defining}</h4><p>${esc(yearRec.defining.text)}</p>${yearRec.notes.trim() ? para(yearRec.notes) : ''}${digital ? media(year, yearRec.media, thumb) : ''}</div>` : ''}
${m ? `<div class="line"><h4>${esc(misogiOf(year))}</h4><p>${esc(m.text)}${m.done === true ? ' (done)' : m.done === false ? ' (not this time)' : ''}</p></div>` : ''}
${o ? `<p class="quiet">A voice note from 25 December ${o.from} was opened this year. It is kept in the journal (${esc(o.file)}).</p>` : ''}
${input.note.trim() ? `<div class="note">${para(input.note)}</div>` : ''}</section>`;
}

function yearPage(input: BookInput, dates: ISODate[]): string {
  const earned = (input.achievements ?? []).filter((a) => a.earned.startsWith(input.year));
  const done = (input.finished ?? []).filter((c) => c.outcome === 'succeeded' && c.date?.startsWith(input.year));
  return `<section class="page"><h2>How the days felt</h2>${feelingsYear(input)}${facts(input, dates)}${edges(input, dates)}
${earned.length ? `<h4>Achievements</h4>${list(earned.map((a) => `${esc(a.text)} <span class="k">${a.kind === 'hours' ? `${a.hours} hours` : '3 months in a row'}</span>`))}` : ''}
${done.length ? `<h4>Challenges done</h4>${list(done.map((c) => esc(c.title)))}` : ''}</section>`;
}

function quarterPage(input: BookInput, first: number): string {
  const months = [0, 1, 2].map((i) => `${input.year}-${String(first + i).padStart(2, '0')}`);
  const dates = months.flatMap(monthDates);
  const lines = months.flatMap((m) => {
    const h = input.months[m]?.highlight.trim();
    return h ? [`<span class="k">${monthName(m)}</span> ${esc(h)}`] : [];
  });
  return `<section class="page quarter"><div class="whose">${input.year}</div><h2>${monthName(months[0])} to ${monthName(months[2])}</h2>
${facts(input, dates)}${lines.length ? `<h4>Highlights</h4>${list(lines)}` : ''}${edges(input, dates)}</section>`;
}

function monthPage(input: BookInput, month: MonthId): string {
  const m = input.months[month];
  const s = m?.setup;
  const lookup = (d: ISODate) => input.days[d];
  const stat = (c: (typeof GOAL_CATEGORIES)[number] | (typeof HOBBY_CATEGORIES)[number]) =>
    ringStat(month, c, input.today, lookup);
  const row = (kind: string, text: string, star: boolean, value: string) =>
    `<li><span class="k">${kind}</span> ${esc(text)}${star ? ' &#9733;' : ''} <span class="v">${value}</span></li>`;
  const readings = sumsOf(Object.fromEntries(Object.entries(input.health).filter(([d]) => monthOf(d) === month)));
  const health = METRIC_KEYS.flatMap((k) => {
    const v = averageOf([readings], k);
    return v == null ? [] : [`<span class="k">${METRICS[k].label}</span> ${METRICS[k].show(v)}`];
  });
  return `<section class="page"><h2>${monthName(month)}</h2>${facts(input, monthDates(month))}
${
  s
    ? `<div class="cols"><div><h4>Daily goals</h4><ul>${GOAL_CATEGORIES.map((c) => row(CATEGORY_LABEL[c], s.goals[c].text, c === s.priority, `${stat(c).percent}%`)).join('')}</ul></div>
<div><h4>Hobbies</h4><ul>${HOBBY_CATEGORIES.map((c) => row(CATEGORY_LABEL[c], s.hobbies[c].text, c === s.skill, formatHours(stat(c).hours ?? 0))).join('')}</ul></div></div>
${m.outlookItems.length ? `<h4>Outlook</h4>${list(m.outlookItems.map((o) => `${esc(o.text)}${m.outlookDone.includes(o.id) ? ' &#10003;' : ''}`))}` : ''}
${s.extremeThing ? `<h4>Kevin’s Rule</h4><p>${esc(s.extremeThing)}${m.extremeDone === true ? ' (done)' : m.extremeDone === false ? ' (not done)' : ''}</p>` : ''}`
    : ''
}
${m?.highlight.trim() ? `<h4>Highlight</h4><p>${esc(m.highlight)}</p>` : ''}
${m?.extremeIncident ? `<h4>Extreme incident</h4><p>${esc(m.extremeIncident.title)}, ${weekdayName(m.extremeIncident.date)} ${dayNumber(m.extremeIncident.date)} (${m.extremeIncident.mark})</p>` : ''}
${health.length ? `<h4>Health, on an average day</h4><p class="row">${health.map((h) => `<span>${h}</span>`).join('')}</p>` : ''}</section>`;
}

function weekPart(input: BookInput, week: WeekId, dates: ISODate[], edition: Edition, thumb?: Thumb): string {
  const home = input.months[monthOfWeek(week)];
  const w = home?.weeks[week];
  const checks = home?.setup?.weeklyChecks;
  const done = (text: string, yes: boolean) =>
    `<span class="${yes ? '' : 'open'}">${yes ? '&#10003; ' : ''}${esc(text)}</span>`;
  const items = [
    ...(w?.priorities ?? []).map((p) => done(p.text, p.done)),
    ...(w?.started && checks ? CHECK_KEYS.filter((k) => checks[k]).map((k) => done(checks[k], w.checks[k])) : []),
  ];
  const strip = weekDates(week)
    .map((d) => {
      const f = feeling(input.days[d]?.feeling);
      return `<i class="${f ? 's' : 's e'}"${f ? ` style="background:${f.color}"` : ''}></i>`;
    })
    .join('');
  const written = dates.map((d) => dayPart(input, d, edition, thumb)).join('');
  if (!written && !items.length && !w?.highlight) return '';
  return `<div class="week"><div class="weekhead"><h4>Week ${weekIndexInMonth(week)} <span class="k">${esc(formatWeekRange(week))}</span></h4><div class="strip">${strip}</div>
${w?.highlight ? `<p class="high">${esc(w.highlight)}</p>` : ''}${items.length ? `<p class="row">${items.join('')}</p>` : ''}</div>${written}</div>`;
}

function dayPart(input: BookInput, date: ISODate, edition: Edition, thumb?: Thumb): string {
  const d = input.days[date];
  const places = edition === 'digital' ? input.placesOf(date) : [];
  if (!d && !places.length) return '';
  const f = feeling(d?.feeling);
  const s = input.months[monthOf(date)]?.setup;
  const kept = d
    ? [
        ...GOAL_CATEGORIES.filter((c) => d.goals[c]).map((c) => s?.goals[c].text || CATEGORY_LABEL[c]),
        ...HOBBY_CATEGORIES.filter((c) => d.hobbies[c]).map((c) => {
          const h = hobbyHours(d, c);
          return `${s?.hobbies[c].text || CATEGORY_LABEL[c]}${h !== 1 ? ` (${formatHours(h)})` : ''}`;
        }),
        ...d.prioritiesDone.map((p) => p.text),
      ]
    : [];
  return `<article><div class="meta">${weekdayName(date)} ${dayNumber(date)} ${monthName(monthOf(date))}${f ? ` &middot; ${swatch(f.score)}${f.score} ${esc(f.name)}` : ''}</div>
${d?.title.trim() ? `<h3>${esc(d.title)}</h3>` : ''}${d?.writing.trim() ? para(d.writing) : ''}${kept.length ? `<p class="kept">${kept.map(esc).join(' &middot; ')}</p>` : ''}${
    places.length
      ? `<p class="kept">${places.map((p) => `<a href="https://maps.apple.com/?ll=${p.lat},${p.lon}&amp;q=${encodeURIComponent('Here')}">Place at ${p.at}</a>`).join(' &middot; ')}</p>`
      : ''
  }${edition === 'digital' && d ? media(date, d.media, thumb) : ''}</article>`;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** The small pictures. Tapped, the page's own script looks for the original beside the page, then in Google Photos. */
function media(owner: string, all: MediaRef[], thumb?: Thumb): string {
  const out = all.map((m) => {
    if (m.kind === 'document') return `<span class="doc">${esc(m.name ?? m.path.replace(/^media\//, ''))}</span>`;
    const name = m.photos ?? googleName(m);
    const long = m.duration ? clock(m.duration) : '';
    const word =
      m.kind === 'photo' ? 'Photo' : `${m.kind === 'video' ? 'Video' : 'Voice note'}${long ? `, ${long}` : ''}`;
    const small = m.kind === 'audio' ? undefined : thumb?.(owner, m);
    return `<a class="m${small ? '' : ' plain'}" href="${googleLink(name)}" target="_blank" rel="noopener" data-kind="${m.kind}" data-name="${esc(name)}">${
      small
        ? `<img src="${small}" alt="${word}" loading="lazy">${m.kind === 'video' ? `<b>${long || 'Video'}</b>` : ''}`
        : `&#9654; ${word}`
    }</a>`;
  });
  return out.length ? `<div class="media">${out.join('')}</div>` : '';
}

const STYLE = `*{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}
@page{margin:18mm 16mm}body{font-family:Georgia,'New York','Times New Roman',serif;color:#2A1E16;font-size:11.5pt;line-height:1.5;margin:0}
h1{font-size:40pt;line-height:1.1;margin:0;font-weight:normal}h2{font-size:26pt;font-weight:normal;margin:0 0 12pt}h3{font-size:13pt;margin:3pt 0}
h4,.k,.v,.meta,.kept,.row,.facts span,.legend,.whose,.quiet,.doc,.plain{font-family:-apple-system,system-ui,Helvetica,Arial,sans-serif}
h4{font-size:10pt;font-weight:600;color:#5E4D40;margin:16pt 0 4pt}p{margin:4pt 0}ul{list-style:none;padding:0;margin:2pt 0}li{margin:3pt 0}
.cover{min-height:235mm;display:flex;flex-direction:column;justify-content:center}.whose{font-size:15pt;color:#5E4D40;margin-bottom:6pt}.line{margin-top:22pt}.note{margin-top:30pt;font-style:italic}
.page{break-before:page}.quarter{min-height:200mm;display:flex;flex-direction:column;justify-content:center}.cols{display:flex;gap:24pt}.cols>div{flex:1}
.k,.quiet{color:#776555;font-size:9pt;font-weight:400;margin-right:4pt}.v{color:#A84F1A;font-size:9.5pt;font-weight:600;white-space:nowrap}
.facts{display:flex;flex-wrap:wrap;gap:8pt 26pt;margin:6pt 0 4pt}.fact b{display:block;font-size:18pt;font-weight:normal}.fact span{font-size:9pt;color:#776555}
.grid{border-collapse:separate;border-spacing:2pt;margin:4pt 0 10pt}.grid th{font:600 8pt Helvetica,sans-serif;color:#776555}.grid .n{font:7pt Helvetica,sans-serif;color:#776555;text-align:right}
.c{width:28pt;height:8pt;border-radius:2pt}.e{border:.5pt dashed #BFAD99}.legend{font-size:8pt;color:#776555;display:flex;flex-wrap:wrap;gap:8pt;margin-bottom:14pt}
.sw{display:inline-block;width:8pt;height:8pt;border-radius:2pt;margin-right:3pt;vertical-align:-.5pt}
.week{margin-top:18pt;border-top:1pt solid #BFAD99}.weekhead{break-inside:avoid;break-after:avoid}.week h4{margin-top:8pt}.strip{display:flex;gap:2pt;margin:4pt 0}.s{width:26pt;height:6pt;border-radius:2pt}
.high{font-size:13pt;font-style:italic}.row{display:flex;flex-wrap:wrap;gap:3pt 14pt;font-size:9.5pt}.open{color:#776555}
article{break-inside:avoid;border-top:.5pt solid #EADFD0;padding:8pt 0;margin-top:6pt}.meta{font-size:9pt;color:#5E4D40}.kept{font-size:9pt;color:#5E4D40}.kept a{color:#A84F1A}`;
const DIGITAL = `body{background:#FBF5EC;font-size:17px;padding:0 20px 80px}main{max-width:720px;margin:0 auto}.cover,.quarter{min-height:70vh}.page{padding-top:72px}article{break-inside:auto}.c{width:auto;min-width:14px}.grid{width:100%}
.media{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px}.m{position:relative;display:block;color:inherit;text-decoration:none}.m img{display:block;height:132px;max-width:100%;object-fit:cover;border-radius:10px}.m b{position:absolute;right:6px;bottom:6px;padding:1px 7px;border-radius:9px;background:rgba(0,0,0,.6);color:#fff;font:600 12px system-ui}
.plain,.doc{font-size:14px;min-height:44px;display:inline-flex;align-items:center;padding:0 16px;border-radius:22px;background:#F1E8DB;color:#A84F1A}.doc{color:#5E4D40}
#big{position:fixed;inset:0;background:rgba(20,14,10,.94);display:none;align-items:center;justify-content:center;z-index:9}#big.on{display:flex}#big img,#big video{max-width:100vw;max-height:100vh}
@media (prefers-color-scheme:dark){.sw,.c:not(.e),.s:not(.e){box-shadow:0 0 0 1px rgba(255,255,255,.28)}body{background:#16110D;color:#F3E9DC}h4,.meta,.kept,.whose,.doc{color:#CDBCA9}.k,.quiet,.open,.fact span,.legend,.grid th,.grid .n{color:#A08E7C}.v,.kept a,.plain{color:#F0A35E}.plain,.doc{background:#2A211B}article{border-color:#30261E}.week{border-color:#5E4D3F}}`;
/** With the album copied into a folder beside this page (or beside it itself), originals play from there, offline. */
export const PLAY = `const big=document.getElementById('big');const close=()=>{big.className='';big.innerHTML=''};
big.onclick=e=>{if(e.target===big||e.target.tagName==='IMG')close()};addEventListener('keydown',e=>{if(e.key==='Escape')close()});
const DIRS=['SK, Life Tracker/','SK%2C%20Life%20Tracker/','Photos/','media/',''];
const here=(el,name,i=0)=>new Promise(r=>{const go=i=>{if(i>=DIRS.length)return r(false);el.onerror=()=>go(i+1);el.src=DIRS[i]+encodeURIComponent(name)};el.onload=el.onloadedmetadata=()=>r(true);go(i)});
document.addEventListener('click',async e=>{const a=e.target.closest('.m');if(!a||a.dataset.away)return;e.preventDefault();const p=a.dataset.kind==='photo';
const el=document.createElement(p?'img':'video');if(!p){el.controls=true;el.playsInline=true;el.preload='metadata'}
if(await here(el,a.dataset.name)){big.innerHTML='';big.appendChild(el);big.className='on';if(!p)el.play().catch(()=>{})}else{a.dataset.away=1;if(!window.open(a.href,'_blank'))location.href=a.href}});`;

/**
 * The yearbook, part by part, so that a long one can be written as it is made and can say which month it is at.
 * By year, quarter, month, week and day. Nothing after today, and no empty page.
 */
export function* bookParts(
  input: BookInput,
  edition: Edition,
  thumb?: Thumb,
): Generator<{ month: MonthId | null; html: string }> {
  const { year } = input;
  const digital = edition === 'digital';
  const all: ISODate[] = [];
  for (let d = `${year}-01-01`; d <= `${year}-12-31`; d = addDays(d, 1)) all.push(d);
  yield {
    month: null,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(input.title)}</title><style>${STYLE}${digital ? DIGITAL : ''}</style></head><body><main>${cover(input, digital, thumb)}${yearPage(input, all)}`,
  };
  const has = (m: MonthId) =>
    !!input.months[m]?.setup ||
    monthDates(m).some((d) => input.days[d] || input.health[d]) ||
    !!input.months[m]?.highlight;
  let quarter = -1;
  // A week is in the month its Sunday falls in; the last one can reach into January and then ends this December.
  const weeks = new Map<MonthId, Map<WeekId, ISODate[]>>();
  for (const d of all) {
    const w = weekOf(d);
    const m = monthOfWeek(w) > `${year}-12` ? `${year}-12` : monthOfWeek(w);
    const inMonth = weeks.get(m) ?? new Map<WeekId, ISODate[]>();
    weeks.set(m, inMonth.set(w, [...(inMonth.get(w) ?? []), d]));
  }
  for (let i = 1; i <= 12; i++) {
    const month = `${year}-${String(i).padStart(2, '0')}`;
    const parts = [...(weeks.get(month) ?? [])].map(([w, dates]) => weekPart(input, w, dates, edition, thumb)).join('');
    if (!parts && !has(month)) continue;
    let html = '';
    const q = Math.floor((i - 1) / 3);
    if (q !== quarter) html += quarterPage(input, q * 3 + 1);
    quarter = q;
    yield { month, html: html + monthPage(input, month) + parts };
  }
  yield {
    month: null,
    html: `</main>${digital ? `<div id="big"></div><script>${PLAY}</script>` : ''}</body></html>`,
  };
}

export function bookHtml(input: BookInput, edition: Edition, thumb?: Thumb): string {
  return [...bookParts(input, edition, thumb)].map((p) => p.html).join('\n');
}
