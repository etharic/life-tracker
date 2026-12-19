import { create } from 'zustand';

/**
 * Look back's quick search, shared between the page and the tab bar's accessory (which iOS draws
 * twice at once, so its state lives here). `minimized`: the page has been scrolled down, so the
 * tab bar has shrunk to its circle and the search pill sits beside it. `open`: the search field is
 * showing at the top of the page.
 */
interface QuickSearch {
  minimized: boolean;
  open: boolean;
  setMinimized: (v: boolean) => void;
  setOpen: (v: boolean) => void;
}

export const useQuickSearch = create<QuickSearch>((set) => ({
  minimized: false,
  open: false,
  setMinimized: (minimized) => set((s) => (s.minimized === minimized ? s : { minimized })),
  setOpen: (open) => set({ open }),
}));
