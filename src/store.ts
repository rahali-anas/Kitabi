import { create } from "zustand";
import type { EntityKind, StorySection } from "./types";
import {
  applyTheme,
  getInitialTheme,
  type Theme,
  type ThemeOrigin,
} from "./lib/theme";

export type AppView = "library" | "story" | "diary" | "journal";

export interface PendingFocus {
  chapterId: string;
  blockId?: string;
  blockIndex?: number;
  token?: string;
}

export interface EntityDialogState {
  kind: EntityKind;
  id: string;
}

export type LibraryModule = "story" | "diary" | "journal";

interface UIState {
  view: AppView;
  activeProjectId: string | null;
  activeChapterId: string | null;
  storySection: StorySection;
  focusMode: boolean;
  theme: Theme;
  searchOpen: boolean;
  pendingFocus: PendingFocus | null;
  /** A diary date requested from the calendar, opened once the diary is ready. */
  pendingDiaryDate: string | null;
  libraryModule: LibraryModule | null;
  entityDialog: EntityDialogState | null;
  setTheme: (theme: Theme) => void;
  /** `origin` is the click point the circular reveal grows from. */
  toggleTheme: (origin?: ThemeOrigin) => void;
  setView: (view: AppView) => void;
  openStoryProject: (projectId: string, chapterId?: string | null) => void;
  openDiaryProject: (projectId: string) => void;
  openJournalProject: (projectId: string) => void;
  goToLibrary: () => void;
  setActiveProject: (projectId: string | null) => void;
  setActiveChapter: (chapterId: string | null) => void;
  setStorySection: (section: StorySection) => void;
  setFocusMode: (focus: boolean) => void;
  toggleFocusMode: () => void;
  setSearchOpen: (open: boolean) => void;
  setPendingFocus: (focus: PendingFocus | null) => void;
  setPendingDiaryDate: (date: string | null) => void;
  setLibraryModule: (module: LibraryModule | null) => void;
  openEntity: (kind: EntityKind, id: string) => void;
  closeEntity: () => void;
}

export const useUI = create<UIState>((set, get) => ({
  view: "library",
  activeProjectId: null,
  activeChapterId: null,
  storySection: "dashboard",
  focusMode: false,
  theme: getInitialTheme(),
  searchOpen: false,
  pendingFocus: null,
  pendingDiaryDate: null,
  libraryModule: null,
  entityDialog: null,
  setTheme: (theme) => {
    applyTheme(theme);
    set({ theme });
  },
  toggleTheme: (origin) => {
    const next: Theme = get().theme === "light" ? "dark" : "light";
    applyTheme(next, origin);
    set({ theme: next });
  },
  setView: (view) => set({ view, focusMode: false, pendingDiaryDate: null }),
  openStoryProject: (projectId, chapterId = null) =>
    set({
      view: "story",
      activeProjectId: projectId,
      activeChapterId: chapterId,
      storySection: "dashboard",
      focusMode: false,
      searchOpen: false,
      pendingFocus: null,
      pendingDiaryDate: null,
      entityDialog: null,
    }),
  openDiaryProject: (projectId) =>
    set({
      view: "diary",
      activeProjectId: projectId,
      activeChapterId: null,
      focusMode: false,
      searchOpen: false,
      pendingFocus: null,
      pendingDiaryDate: null,
      entityDialog: null,
    }),
  openJournalProject: (projectId) =>
    set({
      view: "journal",
      activeProjectId: projectId,
      activeChapterId: null,
      focusMode: false,
      searchOpen: false,
      pendingFocus: null,
      pendingDiaryDate: null,
      entityDialog: null,
    }),
  goToLibrary: () =>
    set({
      view: "library",
      activeProjectId: null,
      activeChapterId: null,
      focusMode: false,
      searchOpen: false,
      pendingFocus: null,
      pendingDiaryDate: null,
      entityDialog: null,
      libraryModule: null,
    }),
  setActiveProject: (projectId) =>
    set({
      activeProjectId: projectId,
      activeChapterId: null,
      searchOpen: false,
      pendingFocus: null,
      pendingDiaryDate: null,
      entityDialog: null,
    }),
  setActiveChapter: (chapterId) =>
    set({ activeChapterId: chapterId, pendingFocus: null }),
  setStorySection: (storySection) =>
    set({
      storySection,
      entityDialog: null,
      pendingFocus: storySection === "manuscript" ? get().pendingFocus : null,
    }),
  setFocusMode: (focusMode) => set({ focusMode }),
  toggleFocusMode: () =>
    set((state) => ({
      focusMode: !state.focusMode,
      storySection:
        !state.focusMode && state.view === "story" ? "manuscript" : state.storySection,
    })),
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setPendingFocus: (pendingFocus) => set({ pendingFocus }),
  setPendingDiaryDate: (pendingDiaryDate) => set({ pendingDiaryDate }),
  setLibraryModule: (libraryModule) => set({ libraryModule }),
  openEntity: (kind, id) => set({ entityDialog: { kind, id } }),
  closeEntity: () => set({ entityDialog: null }),
}));
