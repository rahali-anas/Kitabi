import { useLiveQuery } from "dexie-react-hooks";
import { BookOpen, CalendarDays, Focus, LibraryBig, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import {
  db,
  ensureJournalChapter,
  stampProjectOpened,
  type JournalReady,
} from "../db";
import { formatJournalDate } from "../db";
import { clickOrigin } from "../lib/theme";
import { useUI } from "../store";
import type { ActivityEvent } from "../types";
import { CalendarDialog } from "./activity/CalendarDialog";
import { ChapterEditor } from "../components/editor/ChapterEditor";
import { EntityDialog } from "../components/EntityDialog";
import { IconButton } from "../components/ui/button";
import { Select } from "../components/ui/select";
import { notify } from "../components/ui/toast";
import { WikiResolverProvider } from "../components/wiki";

function JournalShellInner({ projectId }: { projectId: string }) {
  const [ready, setReady] = useState<JournalReady | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const focusMode = useUI((state) => state.focusMode);
  const toggleFocusMode = useUI((state) => state.toggleFocusMode);
  const goToLibrary = useUI((state) => state.goToLibrary);
  const setActiveProject = useUI((state) => state.setActiveProject);
  const setPendingFocus = useUI((state) => state.setPendingFocus);
  const theme = useUI((state) => state.theme);
  const toggleTheme = useUI((state) => state.toggleTheme);

  const project = useLiveQuery(() => db.projects.get(projectId), [projectId]);
  const journalProjects = useLiveQuery(
    () => db.projects.where("type").equals("journal").toArray(),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    setReady(null);
    void ensureJournalChapter(projectId)
      .then((value) => {
        if (!cancelled) setReady(value);
      })
      .catch((error) => {
        if (cancelled) return;
        notify(
          "Could not open the journal",
          error instanceof Error ? error.message : "Local storage is unavailable.",
          "error",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => {
    if (project === null) {
      notify("This journal is gone", "Returning to the library.", "error");
      goToLibrary();
    }
  }, [project, goToLibrary]);

  useEffect(() => {
    if (project) document.title = `${project.name} — Difttari — Kitabi`;
    return () => {
      document.title = "Kitabi";
    };
  }, [project]);

  if (!project) {
    return (
      <div className="journal-shell">
        <div className="journal-loading" role="status">
          Opening the journal…
        </div>
      </div>
    );
  }

  const handleSwitch = async (nextId: string) => {
    if (nextId === projectId) return;
    await stampProjectOpened(nextId);
    setActiveProject(nextId);
    notify("Journal opened", "The page is ready where you left it.");
  };

  const projectOptions =
    journalProjects?.map((entry) => ({ value: entry.id, label: entry.name })) ?? [];

  const handleOpenActivity = (event: ActivityEvent) => {
    setCalendarOpen(false);
    if (event.kind !== "journal" || !ready) return;
    setPendingFocus({
      chapterId: ready.chapter.id,
      blockId: `journal-heading-${event.date}`,
    });
  };

  return (
    <div className={`journal-shell ${focusMode ? "is-focus" : ""}`}>
      {!focusMode ? (
        <header className="journal-masthead">
          <button type="button" className="brand-home" onClick={goToLibrary}>
            <span className="brand-mark" aria-hidden="true">
            ك
            </span>
            <span>
              <span className="brand-name">Kitabi</span>
              <span className="brand-tagline">Difttari</span>
            </span>
          </button>
          <div className="journal-masthead-centre">
            <p className="eyebrow">An endless page</p>
            <p className="journal-project-name">{project.name}</p>
          </div>
          <div className="journal-masthead-actions">
            <div className="journal-project-select">
              <Select
                value={projectId}
                onValueChange={(value) => void handleSwitch(value)}
                options={projectOptions}
                ariaLabel="Switch journal project"
                compact
              />
            </div>
            <IconButton
              label="Open the writing calendar"
              onClick={() => setCalendarOpen(true)}
            >
              <CalendarDays size={17} strokeWidth={1.6} />
            </IconButton>
            <IconButton label="Enter focus mode" onClick={toggleFocusMode}>
              <Focus size={17} strokeWidth={1.6} />
            </IconButton>
            <IconButton
              label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
              onClick={(event) => toggleTheme(clickOrigin(event))}
            >
              {theme === "light" ? (
                <Moon size={17} strokeWidth={1.6} />
              ) : (
                <Sun size={17} strokeWidth={1.6} />
              )}
            </IconButton>
            <IconButton label="Return to the library" onClick={goToLibrary}>
              <LibraryBig size={17} strokeWidth={1.6} />
            </IconButton>
          </div>
        </header>
      ) : null}

      <main className="journal-main">
        {!focusMode ? (
          <div className="journal-running-head" aria-hidden="true">
            <span>
              <BookOpen size={13} strokeWidth={1.6} /> Difttari
            </span>
            <span>{ready ? formatJournalDate(ready.date) : ""}</span>
          </div>
        ) : null}

        {ready ? (
          <ChapterEditor
            key={ready.chapter.id}
            chapter={ready.chapter}
            journalDate={ready.date}
          />
        ) : (
          <p className="loading-copy" role="status">
            Finding the last page…
          </p>
        )}
      </main>

      <div className="journal-foot" aria-hidden={focusMode}>
        {!focusMode ? (
          <span className="journal-foot-note">
            Entries are separated by a date heading, added when a new day begins.
          </span>
        ) : null}
      </div>

      <CalendarDialog
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        projectId={projectId}
        onOpenEvent={handleOpenActivity}
        title="Days in this journal"
        description="Every day kept in this journal, shaded by how much was written. Choose a date to see what was added or changed, time stamped."
      />

      <EntityDialog />
    </div>
  );
}

export function JournalPage() {
  const projectId = useUI((state) => state.activeProjectId);
  if (!projectId) return null;
  return (
    <WikiResolverProvider projectId={projectId}>
      <JournalShellInner projectId={projectId} />
    </WikiResolverProvider>
  );
}
