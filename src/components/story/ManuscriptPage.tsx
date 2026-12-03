import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import {
  createChapter,
  deleteChapter,
  persistChapterOrder,
} from "../../db";
import { useUI } from "../../store";
import type { Chapter } from "../../types";
import { ChapterEditor } from "../editor/ChapterEditor";
import { Button } from "../ui/button";
import { confirmAction } from "../ui/confirm";
import { notify } from "../ui/toast";
import { useStoryData } from "./StoryData";

function ChapterTab({
  chapter,
  index,
  active,
  onSelect,
}: {
  chapter: Chapter;
  index: number;
  active: boolean;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: chapter.id });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={`chapter-tab ${active ? "is-active" : ""} ${isDragging ? "is-dragging" : ""}`}
    >
      <button
        type="button"
        className="chapter-tab-main"
        onClick={onSelect}
        aria-pressed={active}
      >
        <span className="chapter-tab-folio">{String(index + 1).padStart(2, "0")}</span>
        <span className="chapter-tab-copy">
          <span className="chapter-tab-title">{chapter.title || "Untitled chapter"}</span>
          <span className="chapter-tab-status">
            <span className={`status-dot status-${chapter.status}`} aria-hidden="true" />
            {chapter.status}
          </span>
        </span>
      </button>
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="chapter-tab-grip"
        aria-label={`Drag “${chapter.title || "Untitled chapter"}” to reorder`}
        {...attributes}
        {...listeners}
      >
        <GripVertical size={13} strokeWidth={1.6} aria-hidden="true" />
      </button>
    </div>
  );
}

export function ManuscriptPage() {
  const { data } = useStoryData();
  const activeChapterId = useUI((state) => state.activeChapterId);
  const setActiveChapter = useUI((state) => state.setActiveChapter);
  const [busy, setBusy] = useState(false);

  const chapters = data?.chapters ?? [];
  const activeChapter =
    chapters.find((chapter) => chapter.id === activeChapterId) ?? chapters[0];
  const effectiveActiveId = activeChapter?.id ?? null;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    if (!data || data.chapters.length === 0) return;
    if (activeChapterId === null) {
      setActiveChapter(data.chapters[0].id);
    }
  }, [data, activeChapterId, setActiveChapter]);

  if (!data) return null;

  const addChapter = async () => {
    setBusy(true);
    try {
      const chapter = await createChapter(data.project.id);
      setActiveChapter(chapter.id);
    } catch {
      notify("Could not add a chapter", "The manuscript is unchanged.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = chapters.findIndex((chapter) => chapter.id === active.id);
    const newIndex = chapters.findIndex((chapter) => chapter.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const reordered = arrayMove(chapters, oldIndex, newIndex);
    try {
      await persistChapterOrder(
        reordered.map((chapter, index) => ({ id: chapter.id, order: index })),
      );
    } catch {
      notify("Could not reorder the chapters", "The previous order is intact.", "error");
    }
  };

  const handleDelete = async () => {
    if (!activeChapter) return;
    const confirmed = await confirmAction({
      title: `Delete “${activeChapter.title || "Untitled chapter"}”?`,
      description:
        "The chapter and its text will be permanently removed. Characters, notes, and other chapters are not affected.",
      confirmLabel: "Delete chapter",
      tone: "danger",
    });
    if (!confirmed) return;
    const remaining = chapters.filter((chapter) => chapter.id !== activeChapter.id);
    try {
      await deleteChapter(activeChapter.id);
      setActiveChapter(remaining[0]?.id ?? null);
      notify("Chapter deleted", "The rest of the manuscript is untouched.");
    } catch {
      notify("Could not delete the chapter", "Nothing was removed.", "error");
    }
  };

  return (
    <div className="manuscript page">
      <header className="page-head manuscript-head">
        <div>
          <p className="eyebrow">The manuscript</p>
          <h1 className="page-title">{data.project.name}</h1>
          <p className="page-intro">
            Notes toward the finished book. Chapters autosave as you write; drag their
            folios to rearrange the manuscript.
          </p>
        </div>
        <p className="folio-mark" aria-hidden="true">
          III
        </p>
      </header>

      {chapters.length === 0 ? (
        <section className="manuscript-empty">
          <p className="section-kicker">No chapters</p>
          <h2 className="display-title">Begin the manuscript.</h2>
          <p className="lede">
            The first chapter exists as soon as you name it. From there, write and the
            page will keep itself.
          </p>
          <Button
            variant="primary"
            leading={<Plus size={16} strokeWidth={1.7} />}
            onClick={() => void addChapter()}
            disabled={busy}
          >
            Add the first chapter
          </Button>
        </section>
      ) : (
        <>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={(event) => void handleDragEnd(event)}
          >
            <div className="chapter-tabs-wrap">
              <SortableContext
                items={chapters.map((chapter) => chapter.id)}
                strategy={horizontalListSortingStrategy}
              >
                <div className="chapter-tabs" role="group" aria-label="Chapters">
                  {chapters.map((chapter, index) => (
                    <ChapterTab
                      key={chapter.id}
                      chapter={chapter}
                      index={index}
                      active={chapter.id === effectiveActiveId}
                      onSelect={() => setActiveChapter(chapter.id)}
                    />
                  ))}
                  <button
                    type="button"
                    className="chapter-tab-add"
                    onClick={() => void addChapter()}
                    aria-label="New chapter"
                    disabled={busy}
                  >
                    <Plus size={15} strokeWidth={1.7} aria-hidden="true" />
                    <span>New chapter</span>
                  </button>
                </div>
              </SortableContext>
            </div>
          </DndContext>

          {activeChapter ? (
            <ChapterEditor
              key={activeChapter.id}
              chapter={activeChapter}
              folio={chapters.findIndex((chapter) => chapter.id === activeChapter.id) + 1}
              onDelete={() => void handleDelete()}
            />
          ) : (
            <div className="manuscript-empty compact">
              <p className="muted-copy">Choose a folio above to open a chapter.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
