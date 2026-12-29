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

/** Takes an idea out for good. Months and achievements that used it keep their own copy of its words. */
export function deleteEntry(bank: Bank, kind: BankKind, id: string): void {
  takeOut(bank, kind, id);
}

/** A choice carried over from last month, unless its idea has since been deleted or moved to another section. */
export function stillOffered(bank: Bank, kind: BankKind, category: Category, choice: Choice | undefined): boolean {
  return !!choice && bankList(bank, kind, category).some((e) => e.id === choice.bankId);
}
