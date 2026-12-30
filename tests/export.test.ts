import { bookHtml, type BookInput } from '../src/export/book';
import { emptyLine, withDay } from '../src/domain/lines';
import { printedMonths } from '../src/domain/yearbook';
import { viewerHtml } from '../src/export/viewer';
import { emptyDay, emptyMonth, emptyWeek, emptyYear } from '../src/domain/types';
import { readmeText } from '../src/format/readme';

const day = {
  ...emptyDay('2026-11-19'),
  title: 'Finished the </script> chapter',
  feeling: 7,
  writing: 'Long library day.',
};
day.media = [{ kind: 'photo', path: 'media/2026-11-19-1.jpg' }];

describe('viewer.html', () => {
  const html = viewerHtml({
    days: [day],
    months: [emptyMonth('2026-11')],
    years: [],
    note: 'For whoever reads this.',
    generated: '2026-11-19',
  });

  it('is one self-contained page: no external scripts or styles', () => {
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toMatch(/<link[^>]+stylesheet/);
  });

  it('carries the days, titles and feelings, safely embedded', () => {
    const json = /<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)![1];
    const data = JSON.parse(json);
    expect(data.days[0]).toMatchObject({ d: '2026-11-19', t: 'Finished the </script> chapter', f: 7 });
    expect(data.days[0].m[0].p).toBe('2026/2026-11/thumbs/2026-11-19-1.jpg.jpg');
    expect(data.feelings).toHaveLength(11);
  });
});

describe('yearbook', () => {
  const month = emptyMonth('2026-11');
  month.weeks['2026-W47'] = {
    ...emptyWeek(),
    highlight: 'The chapter clicked',
    priorities: [{ id: 'p1', text: 'Send two applications', done: true }],
    started: true,
  };
  const media = [
    { kind: 'photo' as const, path: 'media/LifeTracker_2026-11-19_10-00-00.jpg' },
    { kind: 'audio' as const, path: 'media/2026-11-19-2.m4a', duration: 61 },
    { kind: 'document' as const, path: 'media/lease.pdf', name: 'Lease.pdf' },
  ];
  const input: BookInput = {
    year: '2026',
    title: 'Sam’s 2026',
    today: '2026-12-30',
    days: { '2026-11-19': { ...day, media } },
    months: { '2026-11': month },
    yearRec: { ...emptyYear('2026'), name: 'The <first> one' },
    note: 'For later.',
    health: { '2026-11-19': { steps: 8000, sleep: { minutes: 430, bed: '23:10', wake: '06:40' } } },
    placesOf: () => [{ lat: 50.11, lon: 8.68, at: '09:00' }],
  };

  it('is by year, quarter, month, week and day, with everything entered', () => {
    const html = bookHtml(input, 'print');
    expect(html).toContain('Sam’s 2026');
    expect(html).toContain('The &lt;first&gt; one');
    const order = ['How the days felt', 'October to December', 'November</h2>', 'Week 4', 'Thursday 19 November'];
    const at = order.map((x) => html.indexOf(x));
    expect(at.every((x) => x > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(html).toContain('The chapter clicked');
    expect(html).toContain('Send two applications');
    expect(html).toContain('8,000');
    expect(html).toContain('Finished the &lt;/script&gt; chapter');
  });

  it('without a name only says whose year it is; a day in no written month is still there', () => {
    const html = bookHtml({ ...input, yearRec: undefined, months: {} }, 'print');
    expect(html).toContain('<h1>Sam’s 2026</h1>');
    expect(html).toContain('Long library day.');
  });

  it('days of the last week, which belongs to January, are in the book once', () => {
    const d = { ...emptyDay('2026-12-30'), title: 'Nearly over', feeling: 5 };
    const html = bookHtml({ ...input, days: { [d.date]: d } }, 'print');
    expect(html.match(/<h3>Nearly over<\/h3>/g)).toHaveLength(1);
    expect(html).not.toContain('Thursday 31 December');
  });

  it('on paper: no pictures, sounds or places', () => {
    const html = bookHtml(input, 'print');
    expect(html).not.toMatch(/<img|<audio|<video|<script|maps\.apple|LifeTracker_/);
  });

  it('digital: small pictures, and the original by its name in Google Photos', () => {
    const html = bookHtml(input, 'digital', () => 'data:image/jpeg;base64,AAAA');
    expect(html).toContain('src="data:image/jpeg;base64,AAAA"');
    expect(html).toContain('data-name="LifeTracker_2026-11-19_10-00-00.jpg"');
    expect(html).toContain('data-name="LifeTracker_2026-11-19-2.mp4"');
    expect(html).toContain('Voice note, 1:01');
    expect(html).toContain('Lease.pdf');
    expect(html).toContain('maps.apple.com/?ll=50.11,8.68');
    expect(html).not.toMatch(/<script[^>]+src=|<link/);
  });
});

describe('README.txt', () => {
  it('explains the format and carries the note to future readers', () => {
    const t = readmeText('Read this first.');
    expect(t).toContain('"format": "journal-v2"');
    expect(t).toContain('Read this first.');
    expect(t).toContain('Best day ever');
  });
});

describe('the strip of a year', () => {
  const line = (d: string) => withDay(emptyLine(), { ...emptyDay(d), title: 'x' })!;
  const lines = { '2025-12': line('2025-12-01'), '2026-10': line('2026-10-02'), '2026-11': line('2026-11-02') };
  it('has a month once it is closed, or once closing it is no longer asked for', () => {
    expect(printedMonths('2026', '2026-12-30', lines, {})).toEqual(['2026-10']);
    const closed = {
      ...emptyMonth('2026-11'),
      close: { closedOn: '2026-12-01', keepPriority: true, keepSkill: true, keepLineup: true },
    };
    expect(printedMonths('2026', '2026-12-30', lines, { '2026-11': closed })).toEqual(['2026-10', '2026-11']);
  });
});
