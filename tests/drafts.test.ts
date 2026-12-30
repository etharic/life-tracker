/** Half-finished forms: kept on the phone, back after the app is closed, never over something newer. */
const mockDisk = new Map<string, string>();
jest.mock('../src/state/journal', () => ({
  journalStore: () => ({
    readText: async (p: string) => mockDisk.get(p) ?? null,
    writeText: async (p: string, t: string) => void mockDisk.set(p, t),
  }),
}));

import { DRAFTS, draftOf, dropDraft, flushDrafts, keep, keptOr, loadDrafts, PAUSE } from '../src/state/drafts';

beforeEach(async () => {
  mockDisk.clear();
  await flushDrafts();
  mockDisk.clear();
  await loadDrafts();
});

it('comes back after the app is closed, on the page it was left', async () => {
  keep('setup:2027-01', 'page', 7, 0);
  keep('setup:2027-01', 'draft', { outlook: 'Finish the report' });
  await flushDrafts();
  await loadDrafts();
  expect(keptOr('setup:2027-01', 'page', 0)).toBe(7);
  expect(keptOr('setup:2027-01', 'draft', {})).toEqual({ outlook: 'Finish the report' });
  expect(keptOr('setup:2027-02', 'page', 0)).toBe(0);
});

it('is saved by itself at a pause in typing, once', async () => {
  jest.useFakeTimers();
  for (const t of ['R', 'Ru', 'Run']) {
    keep('challenge:bucket:new', 'title', t, '');
    jest.advanceTimersByTime(PAUSE / 2);
  }
  expect(mockDisk.has(DRAFTS)).toBe(false);
  jest.advanceTimersByTime(PAUSE);
  jest.useRealTimers();
  await flushDrafts();
  expect(mockDisk.get(DRAFTS)).toContain('"Run"');
});

it('gives way to an answer saved elsewhere since', () => {
  keep('week-close:2026-W52', 'highlight', 'Snow', '');
  expect(keptOr('week-close:2026-W52', 'highlight', '')).toBe('Snow');
  expect(keptOr('week-close:2026-W52', 'highlight', 'The interview')).toBe('The interview');
});

it('keeps an answer that was cleared on purpose', () => {
  keep('week-close:2026-W52', 'highlight', '', 'Snow');
  expect(keptOr('week-close:2026-W52', 'highlight', 'Snow')).toBe('');
});

it('is forgotten once the form is finished', async () => {
  keep('misogi:2026', 'text', 'Swim', '');
  dropDraft('misogi:2026');
  await flushDrafts();
  await loadDrafts();
  expect(draftOf('misogi:2026')).toBeUndefined();
});

it('a damaged drafts file never stops the app', async () => {
  mockDisk.set(DRAFTS, '{"cut');
  await loadDrafts();
  expect(draftOf('misogi:2026')).toBeUndefined();
});
