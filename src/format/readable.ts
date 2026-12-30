import { formatLong, monthName } from '../domain/dates';
import { FEELINGS } from '../domain/feelings';
import { mediaTime, type DayEntry, type MonthId } from '../domain/types';
import { googleLink, googleName, hasThumb, thumbFile } from '../photos/names';
import { monthFolder } from './paths';

/** Where the ZIP keeps the readable copy: one Markdown file per month, beside the JSON. */
export const READABLE = 'Readable';

const WORD: Record<string, string> = { photo: 'Photo', video: 'Video', audio: 'Voice note', document: 'Document' };

/**
 * A month as one Markdown page any reader opens without the app (Day One and Journey export the
 * same way): each day with its title, feeling and writing, then its attachments in the order they
 * happened: the small picture, and the original by its name in Google Photos.
 */
export function readableMonth(month: MonthId, days: DayEntry[]): string {
  const out = [`# ${monthName(month)} ${month.slice(0, 4)}`];
  const media = `../${monthFolder(month)}/`;
  for (const d of days.filter((x) => x.date.startsWith(month)).sort((a, b) => (a.date < b.date ? -1 : 1))) {
    if (!d.title && !d.writing && !d.media.length && d.feeling == null) continue;
    out.push('', `## ${formatLong(d.date)}${d.title ? `: ${d.title}` : ''}`);
    const f = FEELINGS.find((x) => x.score === d.feeling);
    if (f) out.push('', `*Felt ${f.score}, ${f.name}*`);
    if (d.writing) out.push('', d.writing);
    const list = d.media.slice().sort((a, b) => (mediaTime(a) < mediaTime(b) ? -1 : 1));
    if (list.length) {
      out.push('');
      for (const m of list) {
        const when = m.takenAt ? ` (${m.takenAt.slice(11, 16)})` : '';
        const name = m.name ?? m.path.replace(/^media\//, '');
        if (m.kind === 'document') {
          out.push(`- ${WORD[m.kind]}${when}: [${name}](${`${media}${m.path}`.replace(/ /g, '%20')})`);
          continue;
        }
        // The small picture is in the ZIP; the original is in Google Photos under this name.
        if (hasThumb(m)) out.push(`![${WORD[m.kind]}](../${thumbFile(d.date, m)})`);
        const there = m.photos ?? googleName(m);
        out.push(`- ${WORD[m.kind]}${when}: [${there}](${googleLink(there)})`);
      }
    }
  }
  return `${out.join('\n')}\n`;
}
