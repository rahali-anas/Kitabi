import { useLiveQuery } from "dexie-react-hooks";
import {
  BookMarked,
  Feather,
  FileText,
  Search as SearchIcon,
  UserRound,
} from "lucide-react";
import {
  useEffect,
  useMemo,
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
import { Dialog, DialogContent, DialogHeader } from "./ui/dialog";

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

export function SearchDialog() {
  const open = useUI((state) => state.searchOpen);
  const setOpen = useUI((state) => state.setSearchOpen);
  const projectId = useUI((state) => state.activeProjectId);
  const setActiveChapter = useUI((state) => state.setActiveChapter);
  const setStorySection = useUI((state) => state.setStorySection);
  const openEntity = useUI((state) => state.openEntity);
  const [query, setQuery] = useState("");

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

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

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
        subtitle: [character.title, character.race].filter(Boolean).join(" · ") || "Character",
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
      const fields = [storyline.title, storyline.description, String(storyline.year)];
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
      setOpen(false);
      return;
    }
    openEntity(result.kind, result.id);
    setOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && results.length > 0) {
      event.preventDefault();
      navigate(results[0]);
    }
  };

  const busy = open && data === undefined;
  const hasQuery = query.trim().length > 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent size="lg" className="search-dialog">
        <DialogHeader
          eyebrow={data?.project ? `Searching · ${data.project.name}` : "Search"}
          title="Find a page"
          description="Search the manuscript, cast, storylines, and notes in this project."
        />
        <div className="search-field">
          <SearchIcon size={18} strokeWidth={1.6} aria-hidden="true" />
          <input
            className="search-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a name, a phrase, a year…"
            aria-label="Search this project"
            autoFocus
          />
          <kbd className="search-kbd">Esc</kbd>
        </div>

        <div className="search-results" aria-live="polite">
          {busy ? (
            <div className="search-state" role="status">
              <span className="search-spinner" aria-hidden="true" />
              Reading the index…
            </div>
          ) : !hasQuery ? (
            <div className="search-state">
              <p className="search-prompt-title">Search across the whole volume.</p>
              <p className="muted-copy">
                Chapter text, character lore, storyline descriptions, and note bodies
                are all included.
              </p>
            </div>
          ) : results.length === 0 ? (
            <div className="search-state">
              <p className="search-prompt-title">No pages match “{query.trim()}”.</p>
              <p className="muted-copy">
                Try a shorter phrase, a character name, or a year.
              </p>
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
                <section key={kind} className="search-group">
                  <h3 className="search-group-title">
                    <Icon size={14} strokeWidth={1.6} aria-hidden="true" />
                    {KIND_LABELS[kind]}
                    <span className="search-count">{group.length}</span>
                  </h3>
                  <ul>
                    {group.map((result) => (
                      <li key={`${result.kind}-${result.id}`}>
                        <button
                          type="button"
                          className="search-result"
                          onClick={() => navigate(result)}
                        >
                          <span className="search-result-title">{result.title}</span>
                          <span className="search-result-subtitle">
                            {result.subtitle}
                          </span>
                          <span className="search-result-snippet">
                            {highlightSegments(result.snippet, query.trim()).map(
                              (segment, index) =>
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
        <footer className="search-footer">
          <span>{results.length} results</span>
          <span className="footer-sep" aria-hidden="true">·</span>
          <span>Press Enter to open the first result</span>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
