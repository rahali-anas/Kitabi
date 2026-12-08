import { useUI } from "../../store";
import type { ActivityEvent } from "../../types";
import { notify } from "../ui/toast";
import { useStoryData } from "../story/StoryData";
import { ActivityCalendar } from "./ActivityCalendar";
import { GoalCard } from "./GoalCard";

export function CalendarPage() {
  const { data } = useStoryData();
  const projectId = useUI((state) => state.activeProjectId);
  const setSection = useUI((state) => state.setStorySection);
  const setActiveChapter = useUI((state) => state.setActiveChapter);
  const openEntity = useUI((state) => state.openEntity);

  const handleOpenEvent = (event: ActivityEvent) => {
    switch (event.kind) {
      case "chapter": {
        const chapter = data?.chapters.find((entry) => entry.id === event.entityId);
        if (!chapter) {
          notify(
            "That chapter is gone",
            "It was deleted after this entry was written down.",
            "error",
          );
          return;
        }
        setSection("manuscript");
        setActiveChapter(chapter.id);
        return;
      }
      case "character":
        openEntity("character", event.entityId);
        return;
      case "note":
        openEntity("note", event.entityId);
        return;
      case "storyline":
        openEntity("storyline", event.entityId);
        return;
      case "power":
        setSection("power");
        return;
      default:
        notify(
          "Nothing to open here",
          "This entry belongs to another volume of the library.",
        );
    }
  };

  return (
    <div className="page calendar-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">The writing calendar</p>
          <h1 className="page-title">Days on the desk.</h1>
          <p className="page-intro">
            Every day that carries ink, shaded by how much was written. Choose a date
            to see what was added or changed, time stamped, and the daily goal that
            keeps the work steady.
          </p>
        </div>
        <p className="folio-mark" aria-hidden="true">
          VIII
        </p>
      </header>

      <GoalCard />

      <ActivityCalendar
        projectId={projectId}
        onOpenEvent={handleOpenEvent}
        className="story-calendar"
      />
    </div>
  );
}
