import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { journalStore } from './journal';

/**
 * What was entered in a form that is not finished yet: kept on the phone, answer by answer, and forgotten once the
 * form is finished. Small and hidden beside the journal; it is no part of it.
 */
export const DRAFTS = '.drafts.json';

/** An answer, and what the journal had for it when it was given (only where that is one plain value). */
type Kept = { v: unknown; was?: unknown };
type Draft = Record<string, Kept>;
let drafts: Record<string, Draft> = {};
let waiting: ReturnType<typeof setTimeout> | undefined;
let saving: Promise<void> = Promise.resolve();

/** A short pause in typing: long enough not to save every letter, short enough to lose nothing. */
export const PAUSE = 400;

export async function loadDrafts(): Promise<void> {
  try {
    const v = JSON.parse((await journalStore().readText(DRAFTS)) ?? '{}') as unknown;
    drafts = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Draft>) : {};
  } catch {
    drafts = {};
  }
}

/** Saves what is waiting at once. */
export function flushDrafts(): Promise<void> {
  if (waiting === undefined) return saving;
  clearTimeout(waiting);
  waiting = undefined;
  const text = JSON.stringify(drafts);
  // One after another, so an older copy never lands last. Storage that is full is reported by the journal's own saves.
  saving = saving.then(() => journalStore().writeText(DRAFTS, text)).catch(() => undefined);
  return saving;
}

function soon(): void {
  clearTimeout(waiting);
  waiting = setTimeout(() => void flushDrafts(), PAUSE);
}

export function draftOf(form: string): Draft | undefined {
  return drafts[form];
}

export function keep(form: string, field: string, value: unknown, was?: unknown): void {
  drafts = { ...drafts, [form]: { ...drafts[form], [field]: was === undefined ? { v: value } : { v: value, was } } };
  soon();
}

/** The form is finished, or what it was about is gone. */
export function dropDraft(form: string): void {
  if (!drafts[form]) return;
  const { [form]: _, ...rest } = drafts;
  drafts = rest;
  soon();
}

/** The answer kept for a field, unless the journal's own was changed elsewhere since: then that is the newer one. */
export function keptOr<T>(form: string, field: string, now: T): T {
  const k = drafts[form]?.[field];
  return k && (!('was' in k) || k.was === now) ? (k.v as T) : now;
}

/** useState for an answer in a form: closed early, or with the app gone, the form opens again as it was left. */
export function useKept<T>(form: string, field: string, initial: T | (() => T)): [T, (v: T | ((p: T) => T)) => void] {
  const [[start, was]] = useState(() => {
    const now = typeof initial === 'function' ? (initial as () => T)() : initial;
    const plain = now === null || typeof now !== 'object' ? now : undefined;
    return [keptOr(form, field, now), plain] as const;
  });
  const [value, setValue] = useState<T>(start);
  const latest = useRef(value);
  const set = useCallback(
    (v: T | ((p: T) => T)) => {
      latest.current = typeof v === 'function' ? (v as (p: T) => T)(latest.current) : v;
      setValue(latest.current);
      keep(form, field, latest.current, was);
    },
    [form, field, was],
  );
  return [value, set];
}

/**
 * Text that belongs in the journal straight away: saved at every short pause in typing, when the app is left, and
 * when the page is closed. `save` compares for itself and does nothing when there is nothing new.
 */
export function useSavedTyping(text: string, save: (text: string) => void): void {
  const latest = useRef({ text, save });
  useEffect(() => {
    latest.current = { text, save };
  });
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => latest.current.save(latest.current.text), PAUSE);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => {
    const now = () => latest.current.save(latest.current.text);
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') now();
    });
    return () => {
      sub.remove();
      now();
    };
  }, []);
}

/** Leaving the app (or the first moment of force-closing it) saves every unfinished form at once. */
export function startDrafts(): () => void {
  const sub = AppState.addEventListener('change', (s) => {
    if (s !== 'active') void flushDrafts();
  });
  return () => sub.remove();
}
