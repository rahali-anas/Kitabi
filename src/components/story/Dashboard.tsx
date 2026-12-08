import {
  ArrowRight,
  BookMarked,
  CalendarDays,
  Feather,
  Link2Off,
  NotebookPen,
  Plus,
  Sparkles,
  UserRound,
} from "lucide-react";
import { useMemo } from "react";
import { createChapter } from "../../db";
import { analyzeChapter, formatRelativeTime } from "../../lib/text";
import { useUI } from "../../store";
import type { StorySection } from "../../types";
import { CHAPTER_STATUS_LABELS } from "../../types";
import { GoalCard } from "../activity/GoalCard";
import { useWikiResolver } from "../wiki";
import { Button } from "../ui/button";
import { useStoryData } from "./StoryData";

export function Dashboard() {
  const { data } = useStoryData();
  const { resolver } = useWikiResolver();
  const setSection = useUI((state) => state.setStorySection);
  const setActiveChapter = useUI((state) => state.setActiveChapter);
  const setPendingFocus = useUI((state) => state.setPendingFocus);

  const chapters = data?.chapters ?? [];
  const analyses = useMemo(
    () => chapters.map((chapter) => analyzeChapter(chapter, resolver)),
    [chapters, resolver],
  );
  const totalWords = analyses.reduce((sum, analysis) => sum + analysis.words, 0);
  const lastChapter = useMemo(
    () => [...chapters].sort((a, b) => b.updated - a.updated)[0],
    [chapters],
  );
  const recent = useMemo(
    () => [...chapters].sort((a, b) => b.updated - a.updated).slice(0, 6),
    [chapters],
  );
  const reminders = useMemo(
    () =>
      analyses.flatMap((analysis) =>
        analysis.broken.map((broken, index) => ({
          chapter: analysis.chapter,
          broken,
          key: `${analysis.chapter.id}-${broken.blockId}-${index}`,
        })),
      ),
    [analyses],
  );

  if (!data) return null;

  const openChapter = (chapterId: string, focus?: { blockId?: string; token?: string }) => {
    setSection("manuscript");
    setActiveChapter(chapterId);
    if (focus) {
      setPendingFocus({
        chapterId,
        blockId: focus.blockId,
        token: focus.token,
      });
    }
  };

  const startChapter = async () => {
    const chapter = await createChapter(data.project.id, "Chapter one");
    openChapter(chapter.id);
  };

  const quickLinks: Array<{ section: StorySection; label: string; meta: string; icon: typeof Feather }> = [
    { section: "index", label: "Index", meta: "Figures and heat", icon: BookMarked },
    { section: "characters", label: "Characters", meta: "The cast", icon: UserRound },
    { section: "storylines", label: "Storylines", meta: "Threads by year", icon: Feather },
    { section: "notes", label: "Notes", meta: "Loose pages", icon: NotebookPen },
    { section: "activity", label: "Calendar", meta: "Days and daily goal", icon: CalendarDays },
    ...(data.project.hasPowerSystem
      ? [
          {
            section: "power" as StorySection,
            label: "Power System",
            meta: "The rules of the world",
            icon: Sparkles,
          },
        ]
      : []),
  ];

  return (
    <div className="dashboard page">
      <header className="page-head dashboard-head">
        <div>
          <p className="eyebrow">The desk</p>
          <h1 className="page-title">Good to see you.</h1>
          
        </div>
        <p className="folio-mark" aria-hidden="true">
          I
        </p>
      </header>

      <section className="continue-section">
        <div className="continue-copy">
          <p className="section-kicker">
            {lastChapter ? "Last writing" : "A fresh page"}
          </p>
          {lastChapter ? (
            <>
              <h2 className="continue-title">{lastChapter.title || "Untitled chapter"}</h2>
              <p className="continue-meta">
                {CHAPTER_STATUS_LABELS[lastChapter.status]}
                <span className="footer-sep" aria-hidden="true">·</span>
                {formatRelativeTime(lastChapter.updated)}
                <span className="footer-sep" aria-hidden="true">·</span>
                {(
                  analyses.find((analysis) => analysis.chapter.id === lastChapter.id)?.words ?? 0
                ).toLocaleString("en-GB")}{" "}
                words
              </p>
              <p className="continue-excerpt">
                {analyses
                  .find((analysis) => analysis.chapter.id === lastChapter.id)
                  ?.text.replace(/\s+/g, " ")
                  .slice(0, 220) || "The page is open, but nothing has been written on it yet."}
              </p>
              <Button
                variant="primary"
                leading={<Feather size={16} strokeWidth={1.7} />}
                onClick={() => openChapter(lastChapter.id)}
              >
                Continue writing
              </Button>
            </>
          ) : (
            <>
              <h2 className="continue-title">The first page</h2>
              <p className="continue-meta">No chapters yet</p>
              <p className="continue-excerpt">
                Every long story begins with one page that did not exist a moment ago.
                Open the manuscript and make the first mark.
              </p>
              <Button
                variant="primary"
                leading={<Plus size={16} strokeWidth={1.7} />}
                onClick={() => void startChapter()}
              >
                Start the first chapter
              </Button>
            </>
          )}
        </div>
        <div className="reminders-block">
          <div className="reminders-head">
            <p className="section-kicker">
              <Link2Off size={14} strokeWidth={1.7} aria-hidden="true" />
              Reminders
            </p>
            <span className="reminder-count">
              {reminders.length === 0
                ? "All links resolve"
                : `${reminders.length} broken ${reminders.length === 1 ? "link" : "links"}`}
            </span>
          </div>
          {reminders.length === 0 ? (
            <p className="reminders-empty">
              Every wiki link in the manuscript leads somewhere. Nothing is waiting
              to be mended.
            </p>
          ) : (
            <ul className="reminder-list">
              {reminders.map(({ chapter, broken, key }) => (
                <li key={key}>
                  <button
                    type="button"
                    className="reminder-item"
                    onClick={() =>
                      openChapter(chapter.id, {
                        blockId: broken.blockId,
                        token: broken.name,
                      })
                    }
                  >
                    <span className="reminder-name">[[{broken.name}]]</span>
                    <span className="reminder-chapter">{chapter.title || "Untitled chapter"}</span>
                    <span className="reminder-snippet">{broken.snippet}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="overview-strip" aria-label="Overview">
        <div className="figure">
          <span className="figure-value">{chapters.length}</span>
          <span className="figure-label">Chapters</span>
        </div>
        <div className="figure">
          <span className="figure-value">{totalWords.toLocaleString("en-GB")}</span>
          <span className="figure-label">Words</span>
        </div>
        <div className="figure">
          <span className="figure-value">{data.characters.length}</span>
          <span className="figure-label">Characters</span>
        </div>
        <div className="figure">
          <span className="figure-value">{data.storylines.length}</span>
          <span className="figure-label">Storylines</span>
        </div>
      </section>

      <div className="dashboard-columns">
        <section className="recent-section">
          <div className="section-head-inline">
            <h2 className="section-title">Recent chapters</h2>
            <button
              type="button"
              className="text-link"
              onClick={() => setSection("manuscript")}
            >
              All chapters <ArrowRight size={14} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
          {recent.length === 0 ? (
            <p className="muted-copy">No chapters yet.</p>
          ) : (
            <ol className="recent-list">
              {recent.map((chapter, index) => {
                const words =
                  analyses.find((analysis) => analysis.chapter.id === chapter.id)?.words ?? 0;
                return (
                  <li key={chapter.id}>
                    <button
                      type="button"
                      className="recent-row"
                      onClick={() => openChapter(chapter.id)}
                    >
                      <span className="recent-index">{String(index + 1).padStart(2, "0")}</span>
                      <span className="recent-main">
                        <span className="recent-title">
                          {chapter.title || "Untitled chapter"}
                        </span>
                        <span className="recent-meta">
                          {CHAPTER_STATUS_LABELS[chapter.status]}
                          <span className="footer-sep" aria-hidden="true">·</span>
                          {words.toLocaleString("en-GB")} words
                          <span className="footer-sep" aria-hidden="true">·</span>
                          {formatRelativeTime(chapter.updated)}
                        </span>
                      </span>
                      <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <div className="dashboard-side">
          <GoalCard compact />
          <section className="quick-jump">
            <h2 className="section-title">Quick jump</h2>
            <div className="quick-list">
              {quickLinks.map((link) => {
                const Icon = link.icon;
                return (
                  <button
                    key={link.section}
                    type="button"
                    className="quick-row"
                    onClick={() => setSection(link.section)}
                  >
                    <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                    <span>
                      <span className="quick-label">{link.label}</span>
                      <span className="quick-meta">{link.meta}</span>
                    </span>
                    <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
