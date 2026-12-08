import type { PartialBlock } from "@blocknote/core";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import { useEffect, useMemo, useRef, useState } from "react";
import { localDateKey, saveDiaryEntry } from "../../db";
import { chapterWordCount, parseBody } from "../../lib/text";
import { useUI } from "../../store";
import type { JournalEntry } from "../../types";
import { TodayProgress } from "../activity/GoalCard";
import { notify } from "../ui/toast";
import { kitabiSchema } from "../wiki";

type SaveState = "saving" | "saved" | "error";

interface DiaryEditorProps {
  entry: JournalEntry;
}

export function DiaryEditor({ entry }: DiaryEditorProps) {
  const focusMode = useUI((state) => state.focusMode);
  const theme = useUI((state) => state.theme);

  const initialContent = useMemo(() => {
    const parsed = parseBody(entry.body);
    return parsed.length ? (parsed as unknown as PartialBlock[]) : undefined;
  }, [entry.id]);

  const editor = useCreateBlockNote({
    schema: kitabiSchema,
    initialContent,
  });

  const proseRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef(editor);
  const mountedRef = useRef(true);
  const loadedRef = useRef(false);
  const dirtyRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const saveNowRef = useRef<() => void>(() => {});
  const entryIdRef = useRef(entry.id);

  editorRef.current = editor;
  entryIdRef.current = entry.id;

  const [wordCount, setWordCount] = useState(() => chapterWordCount(entry.body));
  const [saveState, setSaveState] = useState<SaveState>("saved");

  const saveNow = async () => {
    if (!loadedRef.current || !dirtyRef.current) return;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const body = JSON.stringify(editorRef.current.document);
    dirtyRef.current = false;
    if (mountedRef.current) setSaveState("saving");
    try {
      await saveDiaryEntry(entryIdRef.current, body);
      if (mountedRef.current) setSaveState("saved");
    } catch (error) {
      dirtyRef.current = true;
      if (mountedRef.current) {
        setSaveState("error");
        notify(
          "The diary page did not save",
          error instanceof Error ? error.message : "An unexpected storage error occurred.",
          "error",
        );
      }
    }
  };

  saveNowRef.current = saveNow;

  const scheduleSave = () => {
    dirtyRef.current = true;
    if (mountedRef.current) setSaveState("saving");
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      void saveNowRef.current();
    }, 600);
  };

  useEffect(() => {
    const editable = proseRef.current?.querySelector<HTMLElement>(
      '[contenteditable="true"]',
    );
    editable?.setAttribute("aria-label", "Diary entry body");
  }, []);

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
        const body = JSON.stringify(editorRef.current.document);
        dirtyRef.current = false;
        void saveDiaryEntry(entryIdRef.current, body);
      }
    };
  }, []);

  const handleChange = () => {
    setWordCount(chapterWordCount(JSON.stringify(editorRef.current.document)));
    if (loadedRef.current) scheduleSave();
  };

  return (
    <article className={`diary-editor ${focusMode ? "is-focus" : ""}`}>
      {!focusMode ? (
        <div className="diary-editor-toolbar">
          <span className="diary-entry-kind">
            {entry.date === localDateKey() ? "Today's entry" : "Past entry"}
          </span>
          <span className={`save-indicator save-${saveState}`} role="status" aria-live="polite">
            <span className="save-dot" aria-hidden="true" />
            {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : "Not saved"}
          </span>
        </div>
      ) : null}

      <div className="chapter-prose diary-prose" ref={proseRef}>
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
        />
      </div>

      {!focusMode ? (
        <footer className="diary-editor-footer">
          <span>{wordCount.toLocaleString("en-GB")} words</span>
          <span className="footer-sep" aria-hidden="true">
            ·
          </span>
          <TodayProgress />
          <span className="footer-sep" aria-hidden="true">
            ·
          </span>
          <span>Kept only in this browser</span>
        </footer>
      ) : null}
    </article>
  );
}
