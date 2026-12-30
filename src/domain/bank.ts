import type { Bank, BankEntry, BankKind, Category, Choice } from './types';

/** The ideas of one section, in the order they are shown. */
export function bankList(bank: Bank, kind: BankKind, category: Category): BankEntry[] {
  return (bank[kind] as Record<string, BankEntry[]>)[category] ?? [];
}

function takeOut(bank: Bank, kind: BankKind, id: string): BankEntry | null {
  for (const list of Object.values(bank[kind]) as BankEntry[][]) {
    const i = list.findIndex((e) => e.id === id);
    if (i >= 0) return list.splice(i, 1)[0];
  }
  return null;
}

/**
 * Puts an idea into a section, above the idea `before` (null: at the end). The idea itself stays as
 * it is: same id, words, date and retired state, so the months that used it still find it.
 */
export function moveEntry(bank: Bank, kind: BankKind, id: string, to: Category, before: string | null): void {
  if (before === id) return;
  const e = takeOut(bank, kind, id);
  if (!e) return;
  const list = bankList(bank, kind, to);
  const i = before ? list.findIndex((x) => x.id === before) : -1;
  list.splice(i < 0 ? list.length : i, 0, e);
}

/** Takes an idea off the lists. Its name stays under `deleted`, for the months and achievements that used it. */
export function deleteEntry(bank: Bank, kind: BankKind, id: string): void {
  const e = takeOut(bank, kind, id);
  if (e) bank.deleted.push({ ...e, retired: false, kind });
}

/** Puts a deleted idea of the same words back, with its id, so it is reunited with the months that used it. */
export function reviveEntry(bank: Bank, kind: BankKind, category: Category, text: string): BankEntry | null {
  const same = (e: BankEntry) => e.text.trim().toLowerCase() === text.trim().toLowerCase();
  const i = bank.deleted.findIndex((e) => e.kind === kind && same(e));
  if (i < 0) return null;
  const { id, added } = bank.deleted.splice(i, 1)[0];
  const e: BankEntry = { id, text: text.trim(), added, retired: false };
  bankList(bank, kind, category).push(e);
  return e;
}

/** The name of every idea by its id, the deleted ones too. */
export function bankNames(bank: Bank): Map<string, string> {
  const lists = [...Object.values(bank.goals), ...Object.values(bank.hobbies), bank.deleted] as BankEntry[][];
  return new Map(lists.flatMap((l) => l.map((e) => [e.id, e.text] as const)));
}

/** A choice carried over from last month, unless its idea has since been deleted or moved to another section. */
export function stillOffered(bank: Bank, kind: BankKind, category: Category, choice: Choice | undefined): boolean {
  return !!choice && bankList(bank, kind, category).some((e) => e.id === choice.bankId);
}

/** Takes a deletion back: the idea returns to its section and place, exactly as it was. */
export function undeleteEntry(bank: Bank, kind: BankKind, category: Category, at: number, entry: BankEntry): void {
  bank.deleted = bank.deleted.filter((e) => e.id !== entry.id);
  const list = bankList(bank, kind, category);
  if (!list.some((e) => e.id === entry.id)) list.splice(Math.min(at, list.length), 0, { ...entry });
}
