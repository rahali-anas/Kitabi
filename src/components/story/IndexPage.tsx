import { ArrowRight, Flame, Link2Off, UserRound } from "lucide-react";
import { useMemo } from "react";
import { analyzeChapter, countNameMentions } from "../../lib/text";
import { useUI } from "../../store";
import type { Character, ChapterStatus } from "../../types";
import { CHAPTER_STATUS_LABELS } from "../../types";
import { Tip } from "../ui/tooltip";
import { useWikiResolver } from "../wiki";
import { useStoryData } from "./StoryData";

const STATUSES: ChapterStatus[] = ["draft", "revising", "done"];

export function IndexPage() {
  const { data } = useStoryData();
  const { resolver } = useWikiResolver();
  const setSection = useUI((state) => state.setStorySection);
  const setActiveChapter = useUI((state) => state.setActiveChapter);

  const chapters = data?.chapters ?? [];
  const characters = data?.characters ?? [];

  const analyses = useMemo(
    () => chapters.map((chapter) => analyzeChapter(chapter, resolver)),
    [chapters, resolver],
  );

  const totalWords = analyses.reduce((sum, item) => sum + item.words, 0);
  const averageWords = chapters.length ? Math.round(totalWords / chapters.length) : 0;
  const longest = analyses.reduce<(typeof analyses)[number] | undefined>(
    (best, item) => (!best || item.words > best.words ? item : best),
    undefined,
  );
  const shortest = analyses.reduce<(typeof analyses)[number] | undefined>(
    (best, item) => (!best || item.words < best.words ? item : best),
    undefined,
  );
  const statusTally = STATUSES.reduce<Record<ChapterStatus, number>>(
    (tally, status) => {
      tally[status] = chapters.filter((chapter) => chapter.status === status).length;
      return tally;
    },
    { draft: 0, revising: 0, done: 0 },
  );
  const emptyChapters = analyses.filter((item) => item.words === 0).length;
  const totalBroken = analyses.reduce(
    (sum, item) =>
      sum + new Set(item.broken.map((broken) => broken.name.toLocaleLowerCase())).size,
    0,
  );

  const mentionTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const character of characters as Character[]) {
      let total = 0;
      for (const analysis of analyses) {
        total += countNameMentions(analysis.text, character.name);
      }
      map.set(character.id, total);
    }
    return map;
  }, [characters, analyses]);

  const sortedByMentions = useMemo(
    () =>
      [...characters].sort(
        (a, b) =>
          (mentionTotals.get(b.id) ?? 0) - (mentionTotals.get(a.id) ?? 0) ||
          a.name.localeCompare(b.name),
      ),
    [characters, mentionTotals],
  );
  const mostMentioned = sortedByMentions[0];
  const leastMentioned = sortedByMentions[sortedByMentions.length - 1];
  const neverMentioned = characters.filter((character) => (mentionTotals.get(character.id) ?? 0) === 0);

  const maxMentions = Math.max(
    1,
    ...analyses.flatMap((analysis) =>
      characters.map((character) => countNameMentions(analysis.text, character.name)),
    ),
  );

  const heatLevel = (count: number): number => {
    if (count <= 0) return 0;
    return Math.min(4, Math.max(1, Math.ceil((Math.log1p(count) / Math.log1p(maxMentions)) * 4)));
  };

  const openChapter = (chapterId: string) => {
    setSection("manuscript");
    setActiveChapter(chapterId);
  };

  if (!data) return null;

  return (
    <div className="index-page page">
      <header className="page-head">
        <div>
          <p className="eyebrow">The index</p>
          <h1 className="page-title">Figures &amp; findings</h1>
          <p className="page-intro">
            A measured accounting of the manuscript. Everything here is read directly
            from the pages, so the numbers move as the writing does.
          </p>
        </div>
        <p className="folio-mark" aria-hidden="true">
          II
        </p>
      </header>

      <section className="index-section">
        <div className="index-section-head">
          <span className="section-numeral" aria-hidden="true">
            01
          </span>
          <h2 className="section-title">Manuscript</h2>
        </div>
        <div className="stat-grid">
          <div className="stat">
            <span className="stat-value">{chapters.length}</span>
            <span className="stat-label">Chapters</span>
          </div>
          <div className="stat">
            <span className="stat-value">{totalWords.toLocaleString("en-GB")}</span>
            <span className="stat-label">Total words</span>
          </div>
          <div className="stat">
            <span className="stat-value">{averageWords.toLocaleString("en-GB")}</span>
            <span className="stat-label">Average words</span>
          </div>
          <div className="stat">
            <span className="stat-value">{emptyChapters}</span>
            <span className="stat-label">Empty chapters</span>
          </div>
        </div>
        <div className="stat-detail-grid">
          <div>
            <p className="stat-label">Longest chapter</p>
            <p className="stat-detail-value">
              {longest
                ? `${longest.chapter.title || "Untitled chapter"} · ${longest.words.toLocaleString("en-GB")} words`
                : "No chapters yet"}
            </p>
          </div>
          <div>
            <p className="stat-label">Shortest chapter</p>
            <p className="stat-detail-value">
              {shortest
                ? `${shortest.chapter.title || "Untitled chapter"} · ${shortest.words.toLocaleString("en-GB")} words`
                : "No chapters yet"}
            </p>


          </div>
          
        </div>
        <div className="status-tally">
          {STATUSES.map((status) => (
            <div key={status} className={`tally tally-${status}`}>
              <span className={`status-dot status-${status}`} aria-hidden="true" />
              <span className="tally-label">{CHAPTER_STATUS_LABELS[status]}</span>
              <span className="tally-value">{statusTally[status]}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="index-section">
        <div className="index-section-head">
          <span className="section-numeral" aria-hidden="true">
            02
          </span>
          <h2 className="section-title">The cast</h2>
        </div>
        <div className="stat-grid compact">
          <div className="stat">
            <span className="stat-value">{characters.length}</span>
            <span className="stat-label">Characters</span>
          </div>
          <div className="stat">
            <span className="stat-value">{neverMentioned.length}</span>
            <span className="stat-label">Never mentioned</span>
          </div>
          <div className="stat">
            <span className="stat-value">
              {mostMentioned ? mentionTotals.get(mostMentioned.id) ?? 0 : "—"}
            </span>
            <span className="stat-label">Most mentions</span>
          </div>
          <div className="stat">
            <span className="stat-value">
              {leastMentioned ? mentionTotals.get(leastMentioned.id) ?? 0 : "—"}
            </span>
            <span className="stat-label">Least mentions</span>
          </div>
        </div>
        <div className="cast-summary">
          <div>
            <p className="stat-label">Most mentioned</p>
            <p className="stat-detail-value">
              {mostMentioned
                ? `${mostMentioned.name} · ${mentionTotals.get(mostMentioned.id) ?? 0} appearances`
                : "No characters yet"}
            </p>
          </div>
          <div>
            <p className="stat-label">Least mentioned</p>
            <p className="stat-detail-value">
              {leastMentioned
                ? `${leastMentioned.name} · ${mentionTotals.get(leastMentioned.id) ?? 0} appearances`
                : "No characters yet"}
            </p>
          </div>
        </div>
        <div className="never-mentioned">
          <p className="stat-label">
            <UserRound size={13} strokeWidth={1.6} aria-hidden="true" /> Never appear in
            the manuscript
          </p>
          {neverMentioned.length ? (
            <div className="chip-row">
              {neverMentioned.map((character) => (
                <span key={character.id} className="chip chip-small">
                  {character.name}
                </span>
              ))}
            </div>
          ) : (
            <p className="muted-copy">
              {characters.length
                ? "Every character appears at least once."
                : "No characters in the cast yet."}
            </p>
          )}
        </div>
      </section>

      <section className="index-section">
        <div className="index-section-head">
          <span className="section-numeral" aria-hidden="true">
            03
          </span>
          <h2 className="section-title">Health</h2>
        </div>
        <div className="health-grid">
          <div className="health-card">
            <span className="health-icon" aria-hidden="true">
              <UserRound size={18} strokeWidth={1.5} />
            </span>
            <span className="health-value">{neverMentioned.length}</span>
            <span className="health-label">Characters never mentioned</span>
          </div>
          <div className="health-card">
            <span className="health-icon" aria-hidden="true">
              <Link2Off size={18} strokeWidth={1.5} />
            </span>
            <span className="health-value">{totalBroken}</span>
            <span className="health-label">
              Broken wiki links, deduplicated per chapter
            </span>
          </div>
          <div className="health-card">
            <span className="health-icon" aria-hidden="true">
              <Flame size={18} strokeWidth={1.5} />
            </span>
            <span className="health-value">{emptyChapters}</span>
            <span className="health-label">Empty chapters</span>
          </div>
        </div>
      </section>

      <section className="index-section heatmap-section">
        <div className="index-section-head">
          <span className="section-numeral" aria-hidden="true">
            04
          </span>
          <h2 className="section-title">Character presence</h2>
        </div>
        <p className="section-note">
          Whole-word, case-insensitive mentions of each name in each chapter&apos;s
          text. Darker marks mean denser presence; the scale is logarithmic so one
          crowded chapter does not flatten the rest.
        </p>
        {characters.length === 0 || chapters.length === 0 ? (
          <p className="muted-copy">
            A heatmap needs both a cast and chapters. Add characters and write a chapter
            to see the pattern.
          </p>
        ) : (
          <div className="heatmap-scroll">
            <table className="heatmap">
              <thead>
                <tr>
                  <th scope="col" className="heatmap-corner">
                    Character
                  </th>
                  {chapters.map((chapter, index) => (
                    <th key={chapter.id} scope="col" className="heatmap-chapter">
                      <button
                        type="button"
                        className="heatmap-chapter-link"
                        onClick={() => openChapter(chapter.id)}
                        title={chapter.title}
                      >
                        <span className="heatmap-folio">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <span className="heatmap-chapter-title">
                          {chapter.title || "Untitled"}
                        </span>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {characters.map((character) => (
                  <tr key={character.id}>
                    <th scope="row" className="heatmap-name">
                      {character.name}
                    </th>
                    {analyses.map((analysis) => {
                      const count = countNameMentions(analysis.text, character.name);
                      const level = heatLevel(count);
                      return (
                        <td key={analysis.chapter.id} className="heatmap-cell">
                          <Tip
                            content={
                              count === 0
                                ? `${character.name} does not appear in “${analysis.chapter.title}”.`
                                : `${count} mention${count === 1 ? "" : "s"} in “${analysis.chapter.title}”.`
                            }
                          >
                            <button
                              type="button"
                              className={`heat-cell heat-level-${level}`}
                              onClick={() => openChapter(analysis.chapter.id)}
                              aria-label={`Open ${analysis.chapter.title}: ${character.name}, ${count} mentions`}
                            >
                              {count > 0 ? count : ""}
                            </button>
                          </Tip>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="heatmap-legend" aria-hidden="true">
          <span>Fewer</span>
          {[1, 2, 3, 4].map((level) => (
            <span key={level} className={`heat-swatch heat-level-${level}`} />
          ))}
          <span>More</span>
        </div>
      </section>

      <footer className="index-foot">
        <button type="button" className="text-link" onClick={() => setSection("manuscript")}>
          Open the manuscript <ArrowRight size={14} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </footer>
    </div>
  );
}
