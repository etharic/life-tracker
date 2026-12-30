import { bankList, undeleteEntry } from '../domain/bank';
import { monthOfWeek, weekDates } from '../domain/dates';
import type { Prompt } from '../domain/prompts';
import { promptHome } from '../domain/prompts';
import {
  GOAL_CATEGORIES,
  HOBBY_CATEGORIES,
  type BankKind,
  type Category,
  type ChallengeKind,
  type ISODate,
  type Reminder,
  type WeekId,
} from '../domain/types';
import { useJournal } from './journal';
import { offerUndo } from './undo';

/**
 * Everything that can be deleted, each with its way back. One tap on Undo puts the thing where it
 * was, exactly as it was; nothing asks “are you sure?” first.
 */
const short = (t: string) => (t.length > 28 ? `${t.slice(0, 27).trimEnd()}…` : t);

export function deleteIdea(kind: BankKind, id: string): void {
  const { bank } = useJournal.getState();
  const cats: readonly Category[] = kind === 'goals' ? GOAL_CATEGORIES : HOBBY_CATEGORIES;
  const category = cats.find((c) => bankList(bank, kind, c).some((e) => e.id === id));
  if (!category) return;
  const at = bankList(bank, kind, category).findIndex((e) => e.id === id);
  const entry = bankList(bank, kind, category)[at];
  useJournal.getState().removeBankEntry(kind, id);
  offerUndo(`“${short(entry.text)}” deleted`, () =>
    useJournal.getState().updateBank((b) => undeleteEntry(b, kind, category, at, entry)),
  );
}

export function deleteChallenge(kind: ChallengeKind, id: string): void {
  const list = useJournal.getState().challenges[kind];
  const at = list.findIndex((x) => x.id === id);
  if (at < 0) return;
  const item = list[at];
  useJournal.getState().removeChallenge(kind, id);
  offerUndo(`“${short(item.title)}” deleted`, () => useJournal.getState().restoreChallenge(kind, item, at));
}

/** Takes a commitment off its week, with the day it was ticked on. */
export function removeCommitment(week: WeekId, id: string): void {
  const s = useJournal.getState();
  const list = s.months[monthOfWeek(week)]?.weeks[week]?.priorities ?? [];
  const at = list.findIndex((p) => p.id === id);
  if (at < 0) return;
  const item = list[at];
  const ticked = weekDates(week).filter((d) => s.days[d]?.prioritiesDone.some((p) => p.id === id));
  for (const d of ticked) s.updateDay(d, (x) => void (x.prioritiesDone = x.prioritiesDone.filter((p) => p.id !== id)));
  s.updateWeek(week, (w) => void (w.priorities = w.priorities.filter((p) => p.id !== id)));
  offerUndo(`“${short(item.text)}” removed`, () => {
    const now = useJournal.getState();
    now.updateWeek(week, (w) => {
      if (!w.priorities.some((p) => p.id === id)) w.priorities.splice(Math.min(at, w.priorities.length), 0, item);
    });
    for (const d of ticked) now.updateDay(d, (x) => void x.prioritiesDone.push({ id, text: item.text }));
    now.updateWeek(week, () => undefined);
  });
}

/** Clears reminders from Today, as notifications are cleared: they wait in Plan while still useful. */
export function clearPrompts(prompts: Prompt[]): void {
  const { skipPrompt } = useJournal.getState();
  const before = prompts.map((p) => ({ p, was: skippedAs(p) }));
  for (const p of prompts) skipPrompt(promptHome(p.kind, p.ref), p.id, '');
  offerUndo(prompts.length === 1 ? `“${prompts[0].title}” cleared` : `${prompts.length} reminders cleared`, () => {
    const s = useJournal.getState();
    for (const { p, was } of before) {
      const home = promptHome(p.kind, p.ref);
      if (home.year) s.updateYear(home.year, (y) => void (y.skipped = was ?? null));
      else if (home.month)
        s.updateMonth(home.month, (m) => {
          if (was === undefined) delete m.skipped[p.id];
          else m.skipped[p.id] = was;
        });
    }
  });
}
function skippedAs(p: Prompt): string | undefined {
  const s = useJournal.getState();
  const home = promptHome(p.kind, p.ref);
  if (home.year) return s.years[home.year]?.skipped ?? undefined;
  return home.month ? s.months[home.month]?.skipped[p.id] : undefined;
}

export function clearFeeling(date: ISODate): void {
  const was = useJournal.getState().days[date]?.feeling ?? null;
  if (was == null) return;
  useJournal.getState().updateDay(date, (d) => void (d.feeling = null));
  offerUndo('Feeling cleared', () => useJournal.getState().updateDay(date, (d) => void (d.feeling = was)));
}

export function removeReminder(at: number, save: (next: Reminder[]) => void): void {
  const list = useJournal.getState().settings.reminders;
  const item = list[at];
  if (!item) return;
  save(list.filter((_, k) => k !== at));
  offerUndo(`${item.time} reminder removed`, () => {
    const now = useJournal.getState().settings.reminders;
    if (!now.some((r) => r.time === item.time)) save([...now.slice(0, at), item, ...now.slice(at)]);
  });
}
