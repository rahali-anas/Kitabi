import { useLiveQuery } from "dexie-react-hooks";
import {
  BookHeart,
  CalendarDays,
  Focus,
  LibraryBig,
  Moon,
  Sun,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  db,
  ensureDiaryEntry,
  localDateKey,
  stampProjectOpened,
} from "../db";
import {
  diaryDateParts,
  monthHeading,
  relativeDayLabel,
} from "../lib/dates";
import { clickOrigin } from "../lib/theme";
import { blocksToPlainText, chapterWordCount, stripWikiTokens } from "../lib/text";
import { useUI } from "../store";
import type { ActivityEvent, JournalEntry } from "../types";
import { CalendarDialog } from "./activity/CalendarDialog";
import { DiaryEditor } from "./editor/DiaryEditor";
import { Button, IconButton } from "./ui/button";
import { Select } from "./ui/select";
import { notify } from "./ui/toast";

type OpenState = "loading" | "ready" | "error";

function entryPreview(entry: JournalEntry): string {
  const text = stripWikiTokens(blocksToPlainText(entry.body)).replace(/\s+/g, " ").trim();
  return text;
}

function DateHeading({
  date,
  isToday,
  compact,
}: {
  date: string;
  isToday: boolean;
  compact: boolean;
}) {
  const parts = diaryDateParts(date);
  return (
    <header className={`diary-date-heading ${compact ? "is-compact" : ""}`}>
      <p className="eyebrow">
        <CalendarDays size={13} strokeWidth={1.6} aria-hidden="true" />
        {isToday ? "Today" : "From the diary"}
      </p>
      <p className="diary-weekday">{parts.weekday}</p>
      <h1 className="diary-date">
        <span>{parts.day}</span> {parts.month} <em>{parts.year}</em>
      </h1>
    </header>
  );
}

function DiaryShellInner({ projectId }: { projectId: string }) {
  const today = localDateKey();
  const [selectedDate, setSelectedDate] = useState(today);
  const [openState, setOpenState] = useState<OpenState>("loading");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const focusMode = useUI((state) => state.focusMode);
  const toggleFocusMode = useUI((state) => state.toggleFocusMode);
  const goToLibrary = useUI((state) => state.goToLibrary);
  const setActiveProject = useUI((state) => state.setActiveProject);
  const pendingDiaryDate = useUI((state) => state.pendingDiaryDate);
  const setPendingDiaryDate = useUI((state) => state.setPendingDiaryDate);
  const theme = useUI((state) => state.theme);
  const toggleTheme = useUI((state) => state.toggleTheme);

  const project = useLiveQuery(() => db.projects.get(projectId), [projectId]);
  const diaryProjects = useLiveQuery(
    () => db.projects.where("type").equals("diary").toArray(),
    [],
  );
  const entries = useLiveQuery(async () => {
    const rows = await db.journalEntries
      .where("projectId")
      .equals(projectId)
      .toArray();
    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;
    const date = localDateKey();
    setSelectedDate(date);
    setOpenState("loading");
    void ensureDiaryEntry(projectId, date)
      .then(() => {
        if (!cancelled) setOpenState("ready");
      })
      .catch((error) => {
        if (cancelled) return;
        setOpenState("error");
        notify(
          "Could not open today's diary page",
          error instanceof Error ? error.message : "Local storage is unavailable.",
          "error",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => {
    if (!pendingDiaryDate) return;
    setSelectedDate(pendingDiaryDate);
    setPendingDiaryDate(null);
  }, [pendingDiaryDate, setPendingDiaryDate]);

  useEffect(() => {
    if (project === null) {
      notify("This diary is gone", "Returning to the library.", "error");
      goToLibrary();
    }
  }, [project, goToLibrary]);

  useEffect(() => {
    if (project) document.title = `${project.name} — Modakirati — Kitabi`;
    return () => {
      document.title = "Kitabi";
    };
  }, [project]);

  const groups = useMemo(() => {
    if (!entries) return [];
    const map = new Map<string, JournalEntry[]>();
    for (const entry of entries) {
      const key = entry.date.slice(0, 7);
      const group = map.get(key);
      if (group) group.push(entry);
      else map.set(key, [entry]);
    }
    return Array.from(map.entries());
  }, [entries]);

  const selectedEntry = entries?.find((entry) => entry.date === selectedDate);

  if (!project) {
    return (
      <div className="diary-shell">
        <div className="diary-loading" role="status">
          Opening the diary…
        </div>
      </div>
    );
  }

  const handleSwitch = async (nextId: string) => {
    if (nextId === projectId) return;
    await stampProjectOpened(nextId);
    setActiveProject(nextId);
    notify("Diary opened", "The pages are where you left them.");
  };

  const projectOptions =
    diaryProjects?.map((entry) => ({ value: entry.id, label: entry.name })) ?? [];

  const openEntry = (date: string) => {
    setSelectedDate(date);
    const page = document.querySelector(".diary-sheet");
    page?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  const handleOpenActivity = (event: ActivityEvent) => {
    setCalendarOpen(false);
    if (event.kind === "diary") openEntry(event.date);
  };

  const dateHeading = (
    <DateHeading date={selectedDate} isToday={selectedDate === today} compact={focusMode} />
  );

  return (
    <div className={`diary-shell ${focusMode ? "is-focus" : ""}`}>
      {!focusMode ? (
        <header className="diary-masthead">
          <button type="button" className="brand-home" onClick={goToLibrary}>
            <span className="brand-mark" aria-hidden="true">
              K
            </span>
            <span>
              <span className="brand-name">Kitabi</span>
              <span className="brand-tagline">Modakirati</span>
            </span>
          </button>
          <div className="diary-masthead-centre">
            <p className="eyebrow">A page for each day</p>
            <p className="diary-project-name">{project.name}</p>
          </div>
          <div className="diary-masthead-actions">
            <div className="diary-project-select">
              <Select
                value={projectId}
                onValueChange={(value) => void handleSwitch(value)}
                options={projectOptions}
                ariaLabel="Switch diary project"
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

      <main className="diary-layout">
        {!focusMode ? (
          <aside className="diary-rail" aria-label="Past diary entries">
            <div className="diary-rail-head">
              <p className="section-kicker">
                <BookHeart size={14} strokeWidth={1.6} aria-hidden="true" />
                Days kept
              </p>
              <span className="diary-rail-count">{entries?.length ?? "—"}</span>
            </div>
            {selectedDate !== today ? (
              <Button
                variant="quiet"
                size="sm"
                className="diary-today-button"
                onClick={() => openEntry(today)}
              >
                Return to today
              </Button>
            ) : null}
            {entries === undefined ? (
              <p className="diary-rail-empty">Reading the diary…</p>
            ) : (
              <div className="diary-entry-groups">
                {groups.map(([month, monthEntries]) => (
                  <div key={month} className="diary-entry-group">
                    <p className="diary-month-label">{monthHeading(`${month}-01`)}</p>
                    <ul>
                      {monthEntries.map((entry) => {
                        const parts = diaryDateParts(entry.date);
                        const words = chapterWordCount(entry.body);
                        const preview = entryPreview(entry);
                        const isSelected = entry.date === selectedDate;
                        return (
                          <li key={entry.id}>
                            <button
                              type="button"
                              className={`diary-entry-link ${isSelected ? "is-active" : ""}`}
                              aria-current={isSelected ? "date" : undefined}
                              onClick={() => openEntry(entry.date)}
                            >
                              <span className="diary-entry-day">{parts.day}</span>
                              <span className="diary-entry-copy">
                                <span className="diary-entry-weekday">
                                  {relativeDayLabel(entry.date, today)}
                                  <span className="diary-entry-words">
                                    {words === 0 ? "Blank" : `${words}w`}
                                  </span>
                                </span>
                                <span className="diary-entry-year">{parts.monthYear}</span>
                                {preview ? (
                                  <span className="diary-entry-preview">{preview}</span>
                                ) : null}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </aside>
        ) : null}

        <section className="diary-sheet">
          {!focusMode ? (
            <div className="diary-running-head" aria-hidden="true">
              <span>Modakirati</span>
              <span>{selectedDate === today ? "Today" : "A past day"}</span>
            </div>
          ) : null}
          {dateHeading}

          {openState === "error" ? (
            <div className="diary-open-error">
              <p className="empty-title">The page could not be opened.</p>
              <p className="muted-copy">
                Your existing diary entries are still in the browser. Try opening the
                diary again.
              </p>
              <Button variant="secondary" onClick={goToLibrary}>
                Return to the library
              </Button>
            </div>
          ) : openState === "loading" || !selectedEntry ? (
            <p className="loading-copy" role="status">
              Preparing the page…
            </p>
          ) : (
            <DiaryEditor key={selectedEntry.id} entry={selectedEntry} />
          )}
        </section>
      </main>

      <CalendarDialog
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        projectId={projectId}
        onOpenEvent={handleOpenActivity}
        title="Days in this diary"
        description="Every day kept in this diary, shaded by how much was written. Choose a date to see what was added or changed, time stamped."
      />
    </div>
  );
}

export function DiaryPage() {
  const projectId = useUI((state) => state.activeProjectId);
  if (!projectId) return null;
  return <DiaryShellInner key={projectId} projectId={projectId} />;
}
