import { useEffect } from "react";
import { DiaryPage } from "./components/DiaryPage";
import { JournalPage } from "./components/JournalPage";
import { Library } from "./components/Library";
import { SearchDialog } from "./components/SearchDialog";
import { StoryShell } from "./components/story/StoryShell";
import { ConfirmHost } from "./components/ui/confirm";
import { ToastViewport } from "./components/ui/toast";
import { TooltipProvider } from "./components/ui/tooltip";
import { syncThemeMeta } from "./lib/theme";
import { useUI } from "./store";

export default function App() {
  const view = useUI((state) => state.view);
  const activeProjectId = useUI((state) => state.activeProjectId);
  const focusMode = useUI((state) => state.focusMode);
  const setFocusMode = useUI((state) => state.setFocusMode);
  const toggleFocusMode = useUI((state) => state.toggleFocusMode);
  const setStorySection = useUI((state) => state.setStorySection);
  const setSearchOpen = useUI((state) => state.setSearchOpen);
  const theme = useUI((state) => state.theme);

  // Theme changes are applied by the store (which also runs the circular
  // reveal). Calling applyTheme again here would race the view transition's
  // update callback and could commit the new theme before the old snapshot is
  // captured, making the transition disappear. This effect only keeps the
  // browser chrome's theme-color meta in sync.
  useEffect(() => {
    syncThemeMeta();
  }, [theme]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const modifier = event.ctrlKey || event.metaKey;
      const dialogOpen = Boolean(
        document.querySelector('[role="dialog"][data-state="open"]'),
      );

      if (
        modifier &&
        event.shiftKey &&
        (event.key === "F" || event.key === "f")
      ) {
        if (view === "library" || !activeProjectId) return;
        event.preventDefault();
        if (view === "story") setStorySection("manuscript");
        toggleFocusMode();
        return;
      }

      if (modifier && !event.shiftKey && (event.key === "F" || event.key === "f")) {
        if (view !== "story" || !activeProjectId) return;
        event.preventDefault();
        setSearchOpen(true);
        return;
      }

      if (event.key === "Escape" && focusMode && !dialogOpen) {
        event.preventDefault();
        setFocusMode(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeProjectId,
    focusMode,
    setFocusMode,
    setSearchOpen,
    setStorySection,
    toggleFocusMode,
    view,
  ]);

  useEffect(() => {
    if (view === "library") document.title = "Kitabi";
  }, [view]);

  return (
    <TooltipProvider>
      {view === "library" ? <Library /> : null}
      {view === "story" ? <StoryShell /> : null}
      {view === "diary" ? <DiaryPage /> : null}
      {view === "journal" ? <JournalPage /> : null}
      {view === "story" ? <SearchDialog /> : null}
      <ConfirmHost />
      <ToastViewport />
    </TooltipProvider>
  );
}
