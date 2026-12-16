import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronLeft,
  Feather,
  Moon,
  Pencil,
  Plus,
  Sun,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  createProject,
  db,
  deleteProjectCascade,
  ensureSeedProject,
  renameProject,
  setProjectPowerSystem,
  stampProjectOpened,
} from "../db";
import { clickOrigin } from "../lib/theme";
import { formatRelativeTime } from "../lib/text";
import { useUI, type LibraryModule } from "../store";
import type { ActivityEvent, Project, ProjectType } from "../types";
import { CalendarDialog } from "./activity/CalendarDialog";
import { Button, IconButton } from "./ui/button";
import { confirmAction } from "./ui/confirm";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "./ui/dialog";
import { CheckboxField, Field, Input } from "./ui/field";
import { notify } from "./ui/toast";

const MODULES: Array<{
  type: ProjectType;
  name: string;
  transliteration: string;
  numeral: string;
  description: string;
  icon: typeof BookOpen;
}> = [
  {
    type: "story",
    name: "Qisati",
    transliteration: "My story",
    numeral: "I",
    description:
      "Manage the rules of your world.",
    icon: Feather,
  },
  {
    type: "diary",
    name: "Modakirati",
    transliteration: "My diary",
    numeral: "II",
    description:
      "A dated, private diary.",
    icon: CalendarRange,
  },
  {
    type: "journal",
    name: "Difttari",
    transliteration: "My journal",
    numeral: "III",
    description:
      "One endless page, kept by day.",
    icon: BookOpen,
  },
];

export function Library() {
  const projects = useLiveQuery(() => db.projects.orderBy("updatedAt").reverse().toArray(), []);
  const libraryModule = useUI((state) => state.libraryModule);
  const setLibraryModule = useUI((state) => state.setLibraryModule);
  const openStoryProject = useUI((state) => state.openStoryProject);
  const openDiaryProject = useUI((state) => state.openDiaryProject);
  const openJournalProject = useUI((state) => state.openJournalProject);
  const openEntity = useUI((state) => state.openEntity);
  const setPendingDiaryDate = useUI((state) => state.setPendingDiaryDate);
  const theme = useUI((state) => state.theme);
  const toggleTheme = useUI((state) => state.toggleTheme);

  const [calendarOpen, setCalendarOpen] = useState(false);
  const [createType, setCreateType] = useState<ProjectType | null>(null);
  const [newName, setNewName] = useState("");
  const [newPowerSystem, setNewPowerSystem] = useState(true);
  const [createError, setCreateError] = useState("");
  const [renameTarget, setRenameTarget] = useState<Project | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState("");
  const seedRequested = useRef(false);

  useEffect(() => {
    if (!projects) return;
    if (projects.length > 0) {
      seedRequested.current = false;
      return;
    }
    if (seedRequested.current) return;
    seedRequested.current = true;
    void ensureSeedProject().catch((error) => {
      seedRequested.current = false;
      notify(
        "Could not start the library",
        error instanceof Error ? error.message : "Local storage is unavailable.",
        "error",
      );
    });
  }, [projects]);

  const openProject = async (project: Project) => {
    await stampProjectOpened(project.id);
    if (project.type === "story") openStoryProject(project.id);
    else if (project.type === "diary") openDiaryProject(project.id);
    else if (project.type === "journal") openJournalProject(project.id);
  };

  const handleModuleOpen = (type: ProjectType) => {
    setLibraryModule(type as LibraryModule);
  };

  const handleOpenActivity = async (event: ActivityEvent) => {
    const project = projects?.find((entry) => entry.id === event.projectId);
    setCalendarOpen(false);
    if (!project) {
      notify(
        "That volume is gone",
        "It was deleted after this entry was written down.",
        "error",
      );
      return;
    }
    await stampProjectOpened(project.id);
    if (project.type === "story") {
      openStoryProject(
        project.id,
        event.kind === "chapter" ? event.entityId : null,
      );
      if (
        event.kind === "character" ||
        event.kind === "note" ||
        event.kind === "storyline"
      ) {
        openEntity(event.kind, event.entityId);
      }
    } else if (project.type === "diary") {
      openDiaryProject(project.id);
      if (event.kind === "diary") setPendingDiaryDate(event.date);
    } else {
      openJournalProject(project.id);
    }
  };

  const beginCreate = (type: ProjectType) => {
    setCreateType(type);
    setNewName(
      type === "story"
        ? "Untitled story"
        : type === "diary"
          ? "My diary"
          : "Untitled journal",
    );
    setNewPowerSystem(true);
    setCreateError("");
  };

  const submitCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!createType) return;
    if (!newName.trim()) {
      setCreateError("Give this volume a name.");
      return;
    }
    try {
      const project = await createProject(
        newName,
        createType,
        createType === "story" ? newPowerSystem : false,
      );
      setCreateType(null);
      notify("Volume created", `“${project.name}” is ready.`);
      await stampProjectOpened(project.id);
      if (project.type === "story") openStoryProject(project.id);
      else if (project.type === "diary") openDiaryProject(project.id);
      else openJournalProject(project.id);
    } catch (error) {
      notify(
        "Could not create the volume",
        error instanceof Error ? error.message : "Local storage refused the write.",
        "error",
      );
    }
  };

  const beginRename = (project: Project) => {
    setRenameTarget(project);
    setRenameValue(project.name);
    setRenameError("");
  };

  const submitRename = async (event: FormEvent) => {
    event.preventDefault();
    if (!renameTarget) return;
    if (!renameValue.trim()) {
      setRenameError("A volume needs a name.");
      return;
    }
    try {
      await renameProject(renameTarget.id, renameValue);
      notify("Name changed", `The volume is now “${renameValue.trim()}”.`);
      setRenameTarget(null);
    } catch {
      notify("Could not rename the volume", "Please try again.", "error");
    }
  };

  const handleDelete = async (project: Project) => {
    const confirmed = await confirmAction({
      title: `Delete “${project.name}”?`,
      description:
        "Every chapter, character, storyline, note, power system, diary page, journal entry, and media asset in this project will be permanently removed. This cannot be undone.",
      confirmLabel: "Delete this volume",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await deleteProjectCascade(project.id);
      notify("Volume deleted", "All of its pages and records were removed.");
    } catch {
      notify("Could not delete the volume", "Nothing was removed. Please try again.", "error");
    }
  };

  const handlePowerToggle = async (project: Project) => {
    const next = !project.hasPowerSystem;
    await setProjectPowerSystem(project.id, next);
    notify(
      next ? "Power system shown" : "Power system hidden",
      next
        ? "The Power System section is now part of this project's navigation."
        : "The section is hidden from navigation. Its pages are kept.",
    );
  };

  const activeModule = MODULES.find((entry) => entry.type === libraryModule);
  const moduleProjects = projects?.filter((project) => project.type === libraryModule) ?? [];
  const projectNoun =
    activeModule?.type === "diary"
      ? "diary"
      : activeModule?.type === "journal"
        ? "journal"
        : "story";

  return (
    <div className="library">
      <header className="library-masthead">
        <div className="masthead-brand">
          <span className="brand-mark" aria-hidden="true">
            K
          </span>
          <div>
            <p className="brand-name">Kitabi</p>
            
          </div>
        </div>
        <div className="masthead-meta">
          <span className="masthead-volume">Vol. I · The library</span>
          <IconButton
            label="Open the writing calendar"
            onClick={() => setCalendarOpen(true)}
          >
            <CalendarDays size={17} strokeWidth={1.6} />
          </IconButton>
          <IconButton label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"} onClick={(event) => toggleTheme(clickOrigin(event))}>
            {theme === "light" ? <Moon size={17} strokeWidth={1.6} /> : <Sun size={17} strokeWidth={1.6} />}
          </IconButton>
        </div>
      </header>

      {!libraryModule ? (
        <main className="library-main">
          <section className="library-intro">
            <p className="eyebrow">The shelf</p>
            <h1 className="display-title">Three books, kept close.</h1>
            
          </section>

          <section className="module-list" aria-label="Volumes">
            {MODULES.map((module) => {
              const count = projects?.filter((project) => project.type === module.type).length;
              const Icon = module.icon;
              return (
                <article key={module.type} className="module-row">
                  <button
                    type="button"
                    className="module-open"
                    onClick={() => handleModuleOpen(module.type)}
                  >
                    <span className="module-heading">
                      <span className="module-lead">
                        <span className="module-numeral" aria-hidden="true">
                          {module.numeral}
                        </span>
                        <span className="module-divider" aria-hidden="true" />
                        <span className="module-title">
                          {module.name}
                          <span className="module-translit">
                            {module.transliteration}
                          </span>
                        </span>
                      </span>
                      <span className="module-description">{module.description}</span>
                    </span>
                    <span className="module-side">
                      <span className="module-count">
                        {count === undefined
                          ? "—"
                          : `${count} ${count === 1 ? "project" : "projects"}`}
                      </span>
                      <ArrowRight
                        size={18}
                        strokeWidth={1.5}
                        className="module-arrow"
                        aria-hidden="true"
                      />
                    </span>
                  </button>
                  <div className="module-actions">
                    <Button
                      variant="quiet"
                      size="sm"
                      className="module-new"
                      leading={
                        <Plus
                          size={16}
                          strokeWidth={1.7}
                          className="module-new-icon"
                          aria-hidden="true"
                        />
                      }
                      onClick={() => beginCreate(module.type)}
                    >
                      New {module.type === "diary" ? "diary" : "project"}
                    </Button>
                    <span className="module-rule" aria-hidden="true" />
                    <Icon size={16} strokeWidth={1.4} className="module-icon" aria-hidden="true" />
                  </div>
                </article>
              );
            })}
          </section>

          <footer className="library-footnote">
            <span>All pages are stored in this browser only.</span>
            <span>No account. No network.</span>
          </footer>
        </main>
      ) : (
        <main className="library-main module-index">
          <button type="button" className="back-link" onClick={() => setLibraryModule(null)}>
            <ChevronLeft size={15} strokeWidth={1.7} aria-hidden="true" />
            Back to the shelf
          </button>

          <section className="module-index-head">
            <div>
              <p className="eyebrow">
                Volume {activeModule?.numeral} · {activeModule?.transliteration}
              </p>
              <h1 className="display-title">{activeModule?.name}</h1>
              <p className="lede">{activeModule?.description}</p>
            </div>
            <Button
              variant="primary"
              leading={<Plus size={16} strokeWidth={1.7} />}
              onClick={() => activeModule && beginCreate(activeModule.type)}
            >
              New project
            </Button>
          </section>

          {projects === undefined ? (
            <p className="loading-copy" role="status">
              Taking the volumes down from the shelf…
            </p>
          ) : moduleProjects.length === 0 ? (
            <section className="empty-volume">
              <p className="empty-numeral" aria-hidden="true">
                {activeModule?.numeral}
              </p>
              <h2 className="empty-title">No volumes here yet.</h2>
              <p className="empty-copy">
                Begin a {projectNoun} and its pages will appear here, newest first.
              </p>
              <Button
                variant="primary"
                leading={<Plus size={16} strokeWidth={1.7} />}
                onClick={() => activeModule && beginCreate(activeModule.type)}
              >
                Start a {projectNoun}
              </Button>
            </section>
          ) : (
            <section className="project-table" aria-label="Projects">
              {moduleProjects.map((project) => (
                <article className="project-row" key={project.id}>
                  <button
                    type="button"
                    className="project-open"
                    onClick={() => void openProject(project)}
                  >
                    <span className="project-title">{project.name}</span>
                  </button>
                  <p className="project-last-opened">
                    Last Opened : {formatRelativeTime(project.updatedAt)}
                  </p>
                  <div className="project-actions">
                    {project.type === "story" ? (
                      <button
                        type="button"
                        className={`power-toggle ${project.hasPowerSystem ? "is-on" : ""}`}
                        aria-pressed={project.hasPowerSystem}
                        onClick={() => void handlePowerToggle(project)}
                      >
                        <span className="power-toggle-track" aria-hidden="true">
                          <span className="power-toggle-thumb" />
                        </span>
                        Power system
                      </button>
                    ) : null}
                    <IconButton label={`Rename ${project.name}`} onClick={() => beginRename(project)}>
                      <Pencil size={16} strokeWidth={1.6} />
                    </IconButton>
                    <IconButton label={`Delete ${project.name}`} onClick={() => void handleDelete(project)}>
                      <Trash2 size={16} strokeWidth={1.6} />
                    </IconButton>
                    <Button
                      variant="quiet"
                      size="sm"
                      trailing={<ArrowRight size={14} strokeWidth={1.7} />}
                      onClick={() => void openProject(project)}
                    >
                      Open
                    </Button>
                  </div>
                </article>
              ))}
            </section>
          )}
        </main>
      )}

      <CalendarDialog
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        projectId={null}
        onOpenEvent={(event) => void handleOpenActivity(event)}
        title="The whole library"
        description="Every volume on the shelf, day by day. Choose a date to see what was added or changed, time stamped."
      />

      <Dialog open={createType !== null} onOpenChange={(open) => !open && setCreateType(null)}>
        <DialogContent size="sm">
          <form onSubmit={submitCreate} className="dialog-form">
            <DialogHeader
              title={`New ${
                createType === "story"
                  ? "story"
                  : createType === "diary"
                    ? "diary"
                    : "journal"
              }`}
              description={
                createType === "story"
                  ? "A project with manuscript, cast, storylines, notes, and an index."
                  : createType === "diary"
                    ? "A dated page for each day, with all of your past entries kept alongside."
                    : "A single, continuous page kept by day."
              }
              eyebrow={
                createType === "story"
                  ? "Qisati"
                  : createType === "diary"
                    ? "Modakirati"
                    : "Difttari"
              }
            />
            <Field label="Name" htmlFor="new-project-name" required error={createError}>
              <Input
                id="new-project-name"
                value={newName}
                onChange={(event) => {
                  setNewName(event.target.value);
                  if (createError) setCreateError("");
                }}
                placeholder={
                  createType === "story"
                    ? "My story"
                    : createType === "diary"
                      ? "My diary"
                      : "My journal"
                }
                autoFocus
              />
            </Field>
            {createType === "story" ? (
              <CheckboxField
                id="new-project-power"
                checked={newPowerSystem}
                onChange={setNewPowerSystem}
                label="Enable a power system"
                description="Adds a section for the rules, categories, and limits of this world."
              />
            ) : null}
            <DialogFooter>
              <Button variant="quiet" onClick={() => setCreateType(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" leading={<Check size={15} strokeWidth={1.8} />}>
                Create volume
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={renameTarget !== null}
        onOpenChange={(open) => !open && setRenameTarget(null)}
      >
        <DialogContent size="sm">
          <form onSubmit={submitRename} className="dialog-form">
            <DialogHeader
              title="Rename volume"
              description="The name appears on the shelf. Its contents stay untouched."
              eyebrow="Library"
            />
            <Field label="Name" htmlFor="rename-project" required error={renameError}>
              <Input
                id="rename-project"
                value={renameValue}
                onChange={(event) => {
                  setRenameValue(event.target.value);
                  if (renameError) setRenameError("");
                }}
                autoFocus
              />
            </Field>
            <DialogFooter>
              <Button variant="quiet" onClick={() => setRenameTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Save name
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
