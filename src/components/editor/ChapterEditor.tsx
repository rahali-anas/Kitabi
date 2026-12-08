import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import { useLiveQuery } from "dexie-react-hooks";
import { Clock3, Maximize2, Minimize2, Trash2 } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { db, localDateKey, saveChapter, saveJournal } from "../../db";
import {
  blocksToPlainText,
  chapterWordCount,
  findWikiTokens,
  journalWordCount,
  parseBody,
  readingMinutes,
} from "../../lib/text";
import { useUI } from "../../store";
import type { Chapter, ChapterStatus } from "../../types";
import { CHAPTER_STATUS_LABELS } from "../../types";
import { SuggestionMenuController } from "@blocknote/react";
import { kitabiSchema } from "../wiki";
import { TodayProgress } from "../activity/GoalCard";
import { IconButton } from "../ui/button";
import { Select } from "../ui/select";
import { notify } from "../ui/toast";
import { WikiSuggestionMenu, type WikiSuggestionItem } from "./WikiSuggestionMenu";

type SaveState = "idle" | "saving" | "saved" | "error";

interface ChapterEditorProps {
  chapter: Chapter;
  folio?: number;
  journalDate?: string;
  onDelete?: () => void;
}

const JOURNAL_HEADING_PREFIX = "journal-heading-";

function uniqueMentionedNames(body: string): string[] {
  const names = findWikiTokens(blocksToPlainText(body)).map((token) => token.name);
  return Array.from(new Set(names));
}

function WikiLinkMenuController({
  editor,
  projectId,
}: {
  editor: BlockNoteEditor<any, any, any>;
  projectId: string;
}) {
  const data = useLiveQuery(async () => {
    const [characters, notes] = await Promise.all([
      db.characters.where("projectId").equals(projectId).sortBy("name"),
      db.notes.where("projectId").equals(projectId).toArray(),
    ]);
    return { characters, notes };
  }, [projectId]);

  const getItems = useCallback(
    async (query: string): Promise<WikiSuggestionItem[]> => {
      if (!data) return [];
      const normalized = query.trim().toLocaleLowerCase();
      const matches = (value: string) =>
        !normalized || value.toLocaleLowerCase().includes(normalized);
      const characters = data.characters
        .filter((character) => matches(character.name))
        .slice(0, normalized ? 10 : 7)
        .map<WikiSuggestionItem>((character) => ({
          name: character.name,
          title: character.name,
          subtext: [character.title, character.race].filter(Boolean).join(" · "),
          group: "Characters",
          kind: "character",
        }));
      const notes = data.notes
        .filter((note) => matches(note.title))
        .slice(0, normalized ? 8 : 5)
        .map<WikiSuggestionItem>((note) => ({
          name: note.title,
          title: note.title,
          subtext: note.tags.length ? note.tags.join(" · ") : "Note",
          group: "Notes",
          kind: "note",
        }));
      const items = [...characters, ...notes];
      const trimmed = query.trim();
      if (
        trimmed &&
        !items.some((item) => item.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase())
      ) {
        items.push({
          name: trimmed,
          title: `Link to “${trimmed}”`,
          subtext: "No entry yet — this link will read as broken until one is made.",
          group: "New link",
          kind: "new",
        });
      }
      return items;
    },
    [data],
  );

  const handleItem = useCallback(
    (item: WikiSuggestionItem) => {
      editor.insertInlineContent([
        { type: "wikiLink", props: { name: item.name } },
        { type: "text", text: " ", styles: {} },
      ] as never);
    },
    [editor],
  );

  return (
    <SuggestionMenuController
      triggerCharacter="[["
      getItems={getItems}
      suggestionMenuComponent={WikiSuggestionMenu}
      onItemClick={handleItem}
    />
  );
}

export function ChapterEditor({
  chapter,
  folio,
  journalDate,
  onDelete,
}: ChapterEditorProps) {
  const focusMode = useUI((state) => state.focusMode);
  const toggleFocusMode = useUI((state) => state.toggleFocusMode);
  const setPendingFocus = useUI((state) => state.setPendingFocus);
  const pendingFocus = useUI((state) => state.pendingFocus);
  const theme = useUI((state) => state.theme);

  const isJournal = Boolean(journalDate);
  const initialContent = useMemo(() => {
    const parsed = parseBody(chapter.body);
    return parsed.length ? (parsed as unknown as PartialBlock[]) : undefined;
  }, [chapter.id]);

  const editor = useCreateBlockNote({
    schema: kitabiSchema,
    initialContent,
  });
  const proseRef = useRef<HTMLDivElement | null>(null);

  const [title, setTitle] = useState(
    chapter.title === "__kitabi_journal__" ? "Journal" : chapter.title,
  );
  const [status, setStatus] = useState<ChapterStatus>(chapter.status);
  const [wordCount, setWordCount] = useState(() =>
    journalDate ? journalWordCount(chapter.body) : chapterWordCount(chapter.body),
  );
  const [saveState, setSaveState] = useState<SaveState>("saved");

  const mountedRef = useRef(true);
  const loadedRef = useRef(false);
  const dirtyRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const titleRef = useRef(title);
  const dateRef = useRef(journalDate ?? localDateKey());
  const saveNowRef = useRef<() => void>(() => {});
  const editorRef = useRef(editor);
  const chapterIdRef = useRef(chapter.id);
  const projectIdRef = useRef(chapter.projectId);
  const journalRef = useRef(isJournal);

  editorRef.current = editor;
  chapterIdRef.current = chapter.id;
  projectIdRef.current = chapter.projectId;
  titleRef.current = title;
  journalRef.current = isJournal;
  if (journalDate) dateRef.current = journalDate;

  const writePatch = useCallback(() => {
    const body = JSON.stringify(editorRef.current.document);
    return {
      title: titleRef.current.trim() || "Untitled chapter",
      body,
      mentionedChars: uniqueMentionedNames(body),
    };
  }, []);

  const saveNow = useCallback(async () => {
    if (!loadedRef.current || !dirtyRef.current) return;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const patch = writePatch();
    dirtyRef.current = false;
    if (mountedRef.current) setSaveState("saving");
    try {
      if (journalRef.current) {
        await saveJournal(
          projectIdRef.current,
          chapterIdRef.current,
          patch.body,
          dateRef.current,
        );
      } else {
        await saveChapter(chapterIdRef.current, patch);
      }
      if (mountedRef.current) setSaveState("saved");
    } catch (error) {
      dirtyRef.current = true;
      if (mountedRef.current) {
        setSaveState("error");
        notify(
          "The page did not save",
          error instanceof Error ? error.message : "An unexpected storage error occurred.",
          "error",
        );
      }
    }
  }, [writePatch]);

  saveNowRef.current = saveNow;

  const scheduleSave = useCallback(() => {
    dirtyRef.current = true;
    if (mountedRef.current) setSaveState("saving");
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      void saveNowRef.current();
    }, 600);
  }, []);

  useEffect(() => {
    const editable = proseRef.current?.querySelector<HTMLElement>(
      '[contenteditable="true"]',
    );
    editable?.setAttribute(
      "aria-label",
      isJournal ? "Journal body" : "Chapter body",
    );
  }, [isJournal]);

  useEffect(() => {
    mountedRef.current = true;
    const frame = window.requestAnimationFrame(() => {
      loadedRef.current = true;
    });
    return () => {
      window.cancelAnimationFrame(frame);
      mountedRef.current = false;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (loadedRef.current && dirtyRef.current) {
        const patch = writePatch();
        dirtyRef.current = false;
        if (journalRef.current) {
          void saveJournal(
            projectIdRef.current,
            chapterIdRef.current,
            patch.body,
            dateRef.current,
          );
        } else {
          void saveChapter(chapterIdRef.current, patch);
        }
      }
    };
  }, [writePatch]);

  useEffect(() => {
    setStatus(chapter.status);
  }, [chapter.status]);

  useEffect(() => {
    if (!journalDate) return;
    dateRef.current = journalDate;
  }, [journalDate]);

  useEffect(() => {
    if (!isJournal) return;
    const timer = window.setInterval(() => {
      const today = localDateKey();
      if (today === dateRef.current) return;
      dateRef.current = today;
      const blocks = editorRef.current.document;
      const last = blocks[blocks.length - 1];
      const heading = {
        id: `${JOURNAL_HEADING_PREFIX}${today}`,
        type: "heading",
        props: {
          level: 2,
          textAlignment: "left",
          backgroundColor: "default",
          textColor: "default",
        },
        content: [
          {
            type: "text",
            text: new Intl.DateTimeFormat("en-GB", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            }).format(new Date()),
            styles: {},
          },
        ],
        children: [],
      };
      const paragraph = {
        id: `${JOURNAL_HEADING_PREFIX.replace("heading", "page")}${today}`,
        type: "paragraph",
        props: {
          textAlignment: "left",
          backgroundColor: "default",
          textColor: "default",
        },
        content: [],
        children: [],
      };
      if (last) {
        const inserted = editorRef.current.insertBlocks(
          [heading, paragraph] as never,
          last.id,
          "after",
        );
        const newParagraph = inserted[inserted.length - 1];
        if (newParagraph) {
          editorRef.current.setTextCursorPosition(newParagraph.id, "end");
        }
      }
      setWordCount(journalWordCount(JSON.stringify(editorRef.current.document)));
      dirtyRef.current = true;
      void saveNowRef.current();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [isJournal]);

  useEffect(() => {
    if (!pendingFocus || pendingFocus.chapterId !== chapter.id) return;
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      if (cancelled) return;
      const target = pendingFocus.blockId
        ? editor.getBlock(pendingFocus.blockId)
        : editor.document[pendingFocus.blockIndex ?? 0];
      if (target) {
        editor.setTextCursorPosition(target.id, "start");
        editor.focus();
        const element = document.querySelector<HTMLElement>(
          `[data-id="${target.id}"]`,
        );
        element?.scrollIntoView({ block: "center", behavior: "smooth" });
      }
      setPendingFocus(null);
    }, 90);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [pendingFocus, chapter.id, editor, setPendingFocus]);

  const handleChange = useCallback(() => {
    const body = JSON.stringify(editorRef.current.document);
    setWordCount(isJournal ? journalWordCount(body) : chapterWordCount(body));
    if (loadedRef.current) scheduleSave();
  }, [isJournal, scheduleSave]);

  const handleTitleChange = (event: ChangeEvent<HTMLInputElement>) => {
    setTitle(event.target.value);
    if (loadedRef.current) scheduleSave();
  };

  const handleTitleBlur = () => {
    if (!title.trim()) setTitle("Untitled chapter");
  };

  const handleStatus = async (next: string) => {
    const nextStatus = next as ChapterStatus;
    setStatus(nextStatus);
    try {
      await saveChapter(chapter.id, { status: nextStatus });
    } catch {
      notify("Could not change the status", "The page remains as it was.", "error");
    }
  };

  const minutes = readingMinutes(wordCount);
  const statusOptions = (Object.keys(CHAPTER_STATUS_LABELS) as ChapterStatus[]).map(
    (value) => ({ value, label: CHAPTER_STATUS_LABELS[value] }),
  );

  return (
    <article
      className={`chapter-editor ${focusMode ? "is-focus" : ""} ${
        isJournal ? "is-journal" : ""
      }`}
    >
      {!isJournal && folio ? (
        <p className="chapter-folio" aria-hidden="true">
          Chapter {String(folio).padStart(2, "0")}
        </p>
      ) : null}

      {!focusMode ? (
        <div className="chapter-toolbar">
          <div className="chapter-toolbar-left">
            {!isJournal ? (
              <Select
                value={status}
                onValueChange={(value) => void handleStatus(value)}
                options={statusOptions}
                ariaLabel="Chapter status"
                compact
              />
            ) : (
              <span className="journal-running-label">
                {new Date().toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </span>
            )}
            <span
              className={`save-indicator save-${saveState}`}
              role="status"
              aria-live="polite"
            >
              <span className="save-dot" aria-hidden="true" />
              {saveState === "saving"
                ? "Saving…"
                : saveState === "saved"
                  ? "Saved"
                  : saveState === "error"
                    ? "Not saved"
                    : ""}
            </span>
          </div>
          <div className="chapter-toolbar-right">
            <IconButton
              label={focusMode ? "Leave focus mode" : "Enter focus mode"}
              onClick={toggleFocusMode}
            >
              {focusMode ? (
                <Minimize2 size={17} strokeWidth={1.6} />
              ) : (
                <Maximize2 size={17} strokeWidth={1.6} />
              )}
            </IconButton>
            {!isJournal && onDelete ? (
              <IconButton label="Delete chapter" onClick={onDelete}>
                <Trash2 size={17} strokeWidth={1.6} />
              </IconButton>
            ) : null}
          </div>
        </div>
      ) : null}

      {!isJournal ? (
        <div className="chapter-title-wrap">
          <input
            className="chapter-title-input"
            value={title}
            onChange={handleTitleChange}
            onBlur={handleTitleBlur}
            placeholder="Untitled chapter"
            aria-label="Chapter title"
            spellCheck
          />
          {!focusMode ? (
            <p className="chapter-dateline">
              Last revised{" "}
              {new Date(chapter.updated).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="chapter-prose" ref={proseRef}>
        <BlockNoteView
          editor={editor}
          theme={theme}
          onChange={handleChange}
          formattingToolbar
          linkToolbar
          slashMenu
          sideMenu
          emojiPicker={false}
          filePanel={false}
        >
          <WikiLinkMenuController editor={editor} projectId={chapter.projectId} />
        </BlockNoteView>
      </div>

      {!focusMode ? (
        <footer className="chapter-footer">
          <span>{wordCount.toLocaleString("en-GB")} words</span>
          <span className="footer-sep" aria-hidden="true">
            ·
          </span>
          <span className="chapter-reading-time">
            <Clock3 size={14} strokeWidth={1.6} aria-hidden="true" />
            {minutes ? `${minutes} min read` : "Nothing yet"}
          </span>
          <span className="footer-sep" aria-hidden="true">
            ·
          </span>
          <TodayProgress />
          {isJournal ? (
            <>
              <span className="footer-sep" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                className="text-button"
                onClick={toggleFocusMode}
              >
                Focus
              </button>
            </>
          ) : null}
        </footer>
      ) : null}
    </article>
  );
}
