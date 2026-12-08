import { useLiveQuery } from "dexie-react-hooks";
import {
  BookMarked,
  CalendarDays,
  Compass,
  Feather,
  Focus,
  LayoutDashboard,
  LibraryBig,
  Menu,
  Moon,
  NotebookPen,
  Search,
  Sparkles,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createChapter, db, stampProjectOpened } from "../../db";
import { cn } from "../../lib/cn";
import { useUI } from "../../store";
import type { StorySection } from "../../types";
import { CalendarPage } from "../activity/CalendarPage";
import { ChapterEditor } from "../editor/ChapterEditor";
import { EntityDialog } from "../EntityDialog";
import { IconButton } from "../ui/button";
import { Select } from "../ui/select";
import { notify } from "../ui/toast";
import { WikiResolverProvider } from "../wiki";
import { CharactersPage } from "./CharactersPage";
import { Dashboard } from "./Dashboard";
import { IndexPage } from "./IndexPage";
import { ManuscriptPage } from "./ManuscriptPage";
import { NotesPage } from "./NotesPage";
import { PowerSystemPage } from "./PowerSystemPage";
import { StoryDataProvider, useStoryData } from "./StoryData";
import { StorylinesPage } from "./StorylinesPage";

const SECTION_META: Record<
  StorySection,
  { label: string; numeral: string; icon: typeof LayoutDashboard }
> = {
  dashboard: { label: "Dashboard", numeral: "I", icon: LayoutDashboard },
  index: { label: "Index", numeral: "II", icon: BookMarked },
  manuscript: { label: "Manuscript", numeral: "III", icon: Feather },
  characters: { label: "Characters", numeral: "IV", icon: UserRound },
  storylines: { label: "Storylines", numeral: "V", icon: Compass },
  notes: { label: "Notes", numeral: "VI", icon: NotebookPen },
  power: { label: "Power System", numeral: "VII", icon: Sparkles },
  activity: { label: "Calendar", numeral: "VIII", icon: CalendarDays },
};

function SectionContent({ section }: { section: StorySection }) {
  switch (section) {
    case "dashboard":
      return <Dashboard />;
    case "index":
      return <IndexPage />;
    case "manuscript":
      return <ManuscriptPage />;
    case "characters":
      return <CharactersPage />;
    case "storylines":
      return <StorylinesPage />;
    case "notes":
      return <NotesPage />;
    case "power":
      return <PowerSystemPage />;
    case "activity":
      return <CalendarPage />;
    default:
      return null;
  }
}

function StoryFocus({
  projectId,
}: {
  projectId: string;
}) {
  const data = useStoryData().data;
  const activeChapterId = useUI((state) => state.activeChapterId);
  const setActiveChapter = useUI((state) => state.setActiveChapter);
  const focusMode = useUI((state) => state.focusMode);

  const chapter = useMemo(() => {
    if (!data) return undefined;
    return (
      data.chapters.find((entry) => entry.id === activeChapterId) ??
      [...data.chapters].sort((a, b) => b.updated - a.updated)[0]
    );
  }, [data, activeChapterId]);

  useEffect(() => {
    if (!focusMode) return;
    if (!chapter && data?.chapters.length) {
      setActiveChapter(data.chapters[0].id);
    }
  }, [focusMode, chapter, data, setActiveChapter]);

  if (!data) {
    return (
      <div className="focus-shell">
        <p className="loading-copy" role="status">
          Opening the manuscript…
        </p>
      </div>
    );
  }

  return (
    <div className="focus-shell">
      {chapter ? (
        <ChapterEditor
          key={chapter.id}
          chapter={chapter}
          folio={data.chapters.findIndex((entry) => entry.id === chapter.id) + 1}
        />
      ) : (
        <div className="focus-empty">
          <p className="eyebrow">Focus</p>
          <h1 className="display-title">The page is waiting.</h1>
          <p className="lede">
            Start the first chapter, then the manuscript will open here with nothing
            else around it.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-md"
            onClick={async () => {
              const created = await createChapter(projectId, "Chapter one");
              setActiveChapter(created.id);
            }}
          >
            Start a chapter
          </button>
        </div>
      )}
    </div>
  );
}

function StoryShellInner({ projectId }: { projectId: string }) {
  const { data, loading, missing } = useStoryData();
  const section = useUI((state) => state.storySection);
  const setSection = useUI((state) => state.setStorySection);
  const focusMode = useUI((state) => state.focusMode);
  const toggleFocusMode = useUI((state) => state.toggleFocusMode);
  const setSearchOpen = useUI((state) => state.setSearchOpen);
  const theme = useUI((state) => state.theme);
  const toggleTheme = useUI((state) => state.toggleTheme);
  const goToLibrary = useUI((state) => state.goToLibrary);
  const setActiveProject = useUI((state) => state.setActiveProject);
  const openEntity = useUI((state) => state.entityDialog);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const storyProjects = useLiveQuery(
    () => db.projects.where("type").equals("story").toArray(),
    [],
  );

  useEffect(() => {
    if (missing) {
      notify("This volume is gone", "It may have been deleted. Returning to the library.", "error");
      goToLibrary();
    }
  }, [missing, goToLibrary]);

  useEffect(() => {
    if (!data) return;
    if (data.project.hasPowerSystem === false && section === "power") {
      setSection("dashboard");
    }
  }, [data, section, setSection]);

  useEffect(() => {
    if (data) {
      document.title = `${data.project.name} — Kitabi`;
    }
    return () => {
      document.title = "Kitabi";
    };
  }, [data]);

  const handleProjectSwitch = async (nextId: string) => {
    if (nextId === projectId) return;
    const next = storyProjects?.find((project) => project.id === nextId);
    await stampProjectOpened(nextId);
    setActiveProject(nextId);
    if (section === "power" && next && !next.hasPowerSystem) setSection("dashboard");
    notify("Project opened", next ? `“${next.name}” is now on the desk.` : "The project was opened.");
  };

  const navSections: StorySection[] = [
    "dashboard",
    "index",
    "manuscript",
    "characters",
    "storylines",
    "notes",
    ...(data?.project.hasPowerSystem ? (["power"] as StorySection[]) : []),
    "activity",
  ];
  const activeMeta = SECTION_META[section];
  const projectOptions =
    storyProjects?.map((project) => ({ value: project.id, label: project.name })) ?? [];

  if (focusMode) {
    return (
      <WikiResolverProvider projectId={projectId}>
        <StoryFocus projectId={projectId} />
        <EntityDialog />
      </WikiResolverProvider>
    );
  }

  return (
    <WikiResolverProvider projectId={projectId}>
      <div className={cn("story-shell", `section-${section}`)}>
        <aside className={cn("story-sidebar", mobileNavOpen && "is-open")}>
          <div className="sidebar-brand">
            <button type="button" className="brand-home" onClick={goToLibrary}>
              <span className="brand-mark" aria-hidden="true">
                K
              </span>
              <span>
                <span className="brand-name">Kitabi</span>
                <span className="brand-tagline">Qisati</span>
              </span>
            </button>
            <IconButton
              label="Close navigation"
              className="nav-close"
              onClick={() => setMobileNavOpen(false)}
            >
              <X size={18} strokeWidth={1.6} />
            </IconButton>
          </div>

          <div className="sidebar-project">
            <p className="sidebar-label">Current volume</p>
            <Select
              value={projectId}
              onValueChange={(value) => void handleProjectSwitch(value)}
              options={projectOptions}
              ariaLabel="Switch story project"
              className="sidebar-project-select"
            />
            <button
              type="button"
              className="library-link"
              onClick={goToLibrary}
            >
              <LibraryBig size={14} strokeWidth={1.6} aria-hidden="true" />
              Return to the library
            </button>
          </div>

          <nav className="story-nav" aria-label="Story sections">
            {navSections.map((entry) => {
              const meta = SECTION_META[entry];
              const Icon = meta.icon;
              return (
                <button
                  key={entry}
                  type="button"
                  className={cn("nav-item", section === entry && "is-active")}
                  aria-current={section === entry ? "page" : undefined}
                  onClick={() => {
                    setSection(entry);
                    setMobileNavOpen(false);
                  }}
                >
                  <span className="nav-numeral" aria-hidden="true">
                    {meta.numeral}
                  </span>
                  <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="sidebar-foot">
            <p className="sidebar-quote">
              “A page is a room with the door left open.”
            </p>
            <p className="sidebar-local">Kept only in this browser</p>
          </div>
        </aside>

        {mobileNavOpen ? (
          <button
            type="button"
            className="nav-scrim"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
          />
        ) : null}

        <div className="story-main">
          <header className="running-head">
            <div className="running-head-left">
              <IconButton
                label="Open navigation"
                className="nav-open"
                onClick={() => setMobileNavOpen(true)}
              >
                <Menu size={18} strokeWidth={1.6} />
              </IconButton>
              <span className="running-module">Qisati</span>
              <span className="running-slash" aria-hidden="true">
                /
              </span>
              <span className="running-project">{data?.project.name ?? "…"}</span>
              <span className="running-slash" aria-hidden="true">
                /
              </span>
              <span className="running-section">{activeMeta.label}</span>
            </div>
            <div className="running-head-right">
              <button
                type="button"
                className="search-trigger"
                onClick={() => setSearchOpen(true)}
              >
                <Search size={15} strokeWidth={1.7} aria-hidden="true" />
                <span>Search</span>
                <kbd>Ctrl F</kbd>
              </button>
              <IconButton
                label="Enter focus mode"
                onClick={() => {
                  toggleFocusMode();
                  setSection("manuscript");
                }}
              >
                <Focus size={17} strokeWidth={1.6} />
              </IconButton>
              <IconButton
                label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
                onClick={toggleTheme}
              >
                {theme === "light" ? (
                  <Moon size={17} strokeWidth={1.6} />
                ) : (
                  <Sun size={17} strokeWidth={1.6} />
                )}
              </IconButton>
            </div>
          </header>

          <main className="story-content">
            {loading ? (
              <div className="page-loading" role="status">
                <span className="page-loading-rule" aria-hidden="true" />
                <p>Opening the volume…</p>
              </div>
            ) : data ? (
              <>
                <div className="section-running-head" aria-hidden="true">
                  <span>{data.project.name}</span>
                  <span>{activeMeta.label}</span>
                </div>
                <SectionContent section={section} />
              </>
            ) : null}
          </main>
        </div>

        {openEntity ? <EntityDialog /> : null}
      </div>
    </WikiResolverProvider>
  );
}

export function StoryShell() {
  const projectId = useUI((state) => state.activeProjectId);
  if (!projectId) return null;
  return (
    <StoryDataProvider projectId={projectId}>
      <StoryShellInner projectId={projectId} />
    </StoryDataProvider>
  );
}
