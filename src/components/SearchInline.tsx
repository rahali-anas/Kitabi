import { useLiveQuery } from "dexie-react-hooks";
import {
  BookMarked,
  Feather,
  FileText,
  Search as SearchIcon,
  UserRound,
  X,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { db, JOURNAL_TITLE } from "../db";
import {
  blocksToPlainText,
  highlightSegments,
  makeSearchSnippet,
} from "../lib/text";
import { useUI } from "../store";
import type { Character, Note, Storyline } from "../types";

type ResultKind = "chapter" | "character" | "storyline" | "note";

interface SearchResult {
  id: string;
  kind: ResultKind;
  title: string;
  subtitle: string;
  snippet: string;
}

const KIND_LABELS: Record<ResultKind, string> = {
  chapter: "Manuscript",
  character: "Characters",
  storyline: "Storylines",
  note: "Notes",
};

function includesQuery(value: string, query: string): boolean {
  return value.toLocaleLowerCase().includes(query);
}

export function SearchInline({ projectId }: { projectId: string }) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const setActiveChapter = useUI((state) => state.setActiveChapter);
  const setStorySection = useUI((state) => state.setStorySection);
  const openEntity = useUI((state) => state.openEntity);

  const data = useLiveQuery(async () => {
    if (!projectId) return null;
    const [project, chapters, characters, storylines, notes] = await Promise.all([
      db.projects.get(projectId),
      db.chapters.where("projectId").equals(projectId).toArray(),
      db.characters.where("projectId").equals(projectId).toArray(),
      db.storylines.where("projectId").equals(projectId).toArray(),
      db.notes.where("projectId").equals(projectId).toArray(),
    ]);
    return { project, chapters, characters, storylines, notes };
  }, [projectId]);

  // Focus input after the expand animation starts
  useEffect(() => {
    if (expanded) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 120);
      return () => window.clearTimeout(id);
    }
    setQuery("");
  }, [expanded]);

  // Collapse on outside click
  useEffect(() => {
    if (!expanded) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setExpanded(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [expanded]);

  const results = useMemo<SearchResult[]>(() => {
    if (!data) return [];
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return [];
    const collected: SearchResult[] = [];

    for (const chapter of data.chapters) {
      if (chapter.title === JOURNAL_TITLE) continue;
      const text = blocksToPlainText(chapter.body);
      const searchable = `${chapter.title}\n${text}`;
      if (!includesQuery(searchable, normalized)) continue;
      collected.push({
        id: chapter.id,
        kind: "chapter",
        title: chapter.title || "Untitled chapter",
        subtitle: "Chapter",
        snippet: makeSearchSnippet(
          [
            { text: chapter.title, prefix: "" },
            { text, prefix: "" },
          ],
          normalized,
        ),
      });
    }

    for (const character of data.characters as Character[]) {
      const fields = [
        character.name,
        character.title,
        character.race,
        character.sex,
        character.age,
        character.powers.join(" "),
        character.lore,
      ];
      if (!includesQuery(fields.join("\n"), normalized)) continue;
      collected.push({
        id: character.id,
        kind: "character",
        title: character.name,
        subtitle:
          [character.title, character.race].filter(Boolean).join(" · ") ||
          "Character",
        snippet: makeSearchSnippet(
          [
            { text: character.name },
            { text: character.title, prefix: "" },
            { text: character.lore, prefix: "" },
          ],
          normalized,
        ),
      });
    }

    for (const storyline of data.storylines as Storyline[]) {
      const fields = [
        storyline.title,
        storyline.description,
        String(storyline.year),
      ];
      if (!includesQuery(fields.join("\n"), normalized)) continue;
      collected.push({
        id: storyline.id,
        kind: "storyline",
        title: storyline.title,
        subtitle: `${storyline.year}`,
        snippet: makeSearchSnippet(
          [
            { text: storyline.title },
            { text: storyline.description, prefix: "" },
          ],
          normalized,
        ),
      });
    }

    for (const note of data.notes as Note[]) {
      const fields = [note.title, note.body, note.tags.join(" ")];
      if (!includesQuery(fields.join("\n"), normalized)) continue;
      collected.push({
        id: note.id,
        kind: "note",
        title: note.title,
        subtitle: note.tags.length ? note.tags.join(" · ") : "Note",
        snippet: makeSearchSnippet(
          [
            { text: note.title },
            { text: note.body, prefix: "" },
          ],
          normalized,
        ),
      });
    }

    return collected.slice(0, 60);
  }, [data, query]);

  const grouped = useMemo(() => {
    const map = new Map<ResultKind, SearchResult[]>();
    for (const result of results) {
      const existing = map.get(result.kind) ?? [];
      existing.push(result);
      map.set(result.kind, existing);
    }
    return map;
  }, [results]);

  const navigate = (result: SearchResult) => {
    if (result.kind === "chapter") {
      setActiveChapter(result.id);
      setStorySection("manuscript");
    } else {
      openEntity(result.kind, result.id);
    }
    setExpanded(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setExpanded(false);
      return;
    }
    if (event.key === "Enter" && results.length > 0) {
      event.preventDefault();
      navigate(results[0]);
    }
  };

  const hasQuery = query.trim().length > 0;

  return (
    <div
      ref={containerRef}
      className={`search-inline ${expanded ? "is-expanded" : ""}`}
    >
      {/* Animated width shell */}
      <div className="search-inline-shell">
        <button
          type="button"
          className="search-inline-trigger"
          onClick={() => setExpanded(true)}
          tabIndex={expanded ? -1 : 0}
          aria-hidden={expanded}
        >
          <SearchIcon size={15} strokeWidth={1.7} aria-hidden="true" />
          <span>Search</span>
          <kbd>Ctrl F</kbd>
        </button>

        {/* Expanded field — fades/slides in */}
        <div className="search-inline-field" aria-hidden={!expanded}>
          <SearchIcon size={15} strokeWidth={1.7} aria-hidden="true" />
          <input
            ref={inputRef}
            className="search-inline-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search this project…"
            aria-label="Search this project"
            tabIndex={expanded ? 0 : -1}
          />
          <button
            type="button"
            className="search-inline-close"
            onClick={() => setExpanded(false)}
            aria-label="Close search"
            tabIndex={expanded ? 0 : -1}
          >
            <X size={14} strokeWidth={1.8} />
          </button>
        </div>
      </div>

      {/* Results panel — slides/fades down */}
      <div
        className={`search-inline-panel ${expanded ? "is-open" : ""}`}
        aria-live="polite"
        aria-hidden={!expanded}
      >
        {!hasQuery ? (
          <div className="search-inline-state">
            Search chapter text, characters, storylines, and notes.
          </div>
        ) : results.length === 0 ? (
          <div className="search-inline-state">
            No pages match “{query.trim()}”.
          </div>
        ) : (
          (Object.keys(KIND_LABELS) as ResultKind[]).map((kind) => {
            const group = grouped.get(kind);
            if (!group?.length) return null;
            const Icon =
              kind === "chapter"
                ? Feather
                : kind === "character"
                  ? UserRound
                  : kind === "storyline"
                    ? BookMarked
                    : FileText;
            return (
              <section key={kind} className="search-inline-group">
                <h3 className="search-inline-group-title">
                  <Icon size={13} strokeWidth={1.6} aria-hidden="true" />
                  {KIND_LABELS[kind]}
                  <span className="search-inline-count">{group.length}</span>
                </h3>
                <ul>
                  {group.map((result) => (
                    <li key={`${result.kind}-${result.id}`}>
                      <button
                        type="button"
                        className="search-inline-result"
                        onClick={() => navigate(result)}
                      >
                        <span className="search-inline-result-title">
                          {result.title}
                        </span>
                        <span className="search-inline-result-subtitle">
                          {result.subtitle}
                        </span>
                        <span className="search-inline-result-snippet">
                          {highlightSegments(
                            result.snippet,
                            query.trim(),
                          ).map((segment, index) =>
                            segment.match ? (
                              <mark key={index}>{segment.text}</mark>
                            ) : (
                              <span key={index}>{segment.text}</span>
                            ),
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}