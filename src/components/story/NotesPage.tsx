import { Pencil, Pin, Plus, Trash2, X } from "lucide-react";
import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { db, logActivity, makeId } from "../../db";
import { countWords } from "../../lib/text";
import type { Note } from "../../types";
import { WikiRichText } from "../wiki";
import { Button, IconButton } from "../ui/button";
import { CheckboxField } from "../ui/field";
import { confirmAction } from "../ui/confirm";
import { Dialog, DialogContent, DialogFooter, DialogHeader } from "../ui/dialog";
import { Field, Input, Textarea } from "../ui/field";
import { Select } from "../ui/select";
import { notify } from "../ui/toast";
import { useStoryData } from "./StoryData";

interface NoteDraft {
  title: string;
  body: string;
  tags: string[];
  pinned: boolean;
}

function NoteDialog({
  open,
  projectId,
  note,
  onClose,
}: {
  open: boolean;
  projectId: string;
  note: Note | null;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<NoteDraft>({
    title: "",
    body: "",
    tags: [],
    pinned: false,
  });
  const [tagInput, setTagInput] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(
      note
        ? { title: note.title, body: note.body, tags: [...note.tags], pinned: note.pinned }
        : { title: "", body: "", tags: [], pinned: false },
    );
    setTagInput("");
    setError("");
  }, [open, note]);

  const addTag = () => {
    const value = tagInput.trim();
    if (!value) return;
    if (!draft.tags.some((tag) => tag.toLocaleLowerCase() === value.toLocaleLowerCase())) {
      setDraft((current) => ({ ...current, tags: [...current.tags, value] }));
    }
    setTagInput("");
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft.title.trim()) {
      setError("A title is required.");
      return;
    }
    setSaving(true);
    const timestamp = Date.now();
    const record: Note = {
      id: note?.id ?? makeId(),
      projectId,
      title: draft.title.trim(),
      body: draft.body,
      tags: draft.tags,
      pinned: draft.pinned,
      created: note?.created ?? timestamp,
      updated: timestamp,
    };
    try {
      await db.notes.put(record);
      void logActivity({
        projectId,
        kind: "note",
        action: note ? "updated" : "created",
        entityId: record.id,
        title: record.title,
        words: countWords(record.body) - (note ? countWords(note.body) : 0),
      }).catch(() => undefined);
      notify(note ? "Note updated" : "Note added", `“${record.title}” is in the notebook.`);
      onClose();
    } catch {
      notify("Could not save the note", "The notebook is unchanged.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent size="lg">
        <form onSubmit={handleSubmit} className="dialog-form">
          <DialogHeader
            eyebrow={note ? "Edit note" : "New note"}
            title={note ? note.title : "A loose page"}
            description="Plain text, kept alongside the manuscript. [[Wiki links]] are rendered when the note is read."
          />
          <Field label="Title" htmlFor="note-title" required error={error}>
            <Input
              id="note-title"
              value={draft.title}
              onChange={(event) => {
                setDraft((current) => ({ ...current, title: event.target.value }));
                if (error) setError("");
              }}
              autoFocus
            />
          </Field>
          <div className="field">
            <span className="field-label">Tags</span>
            <div className="chip-input-row">
              <Input
                value={tagInput}
                onChange={(event) => setTagInput(event.target.value)}
                onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addTag();
                  }
                }}
                placeholder="Add a tag and press Enter"
                aria-label="Add a tag"
              />
              <Button variant="secondary" onClick={addTag}>
                Add
              </Button>
            </div>
            {draft.tags.length ? (
              <div className="chip-row">
                {draft.tags.map((tag) => (
                  <span key={tag} className="chip chip-tag">
                    {tag}
                    <button
                      type="button"
                      className="chip-remove"
                      aria-label={`Remove tag ${tag}`}
                      onClick={() =>
                        setDraft((current) => ({
                          ...current,
                          tags: current.tags.filter((value) => value !== tag),
                        }))
                      }
                    >
                      <X size={12} strokeWidth={1.8} />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="field-hint">No tags yet.</p>
            )}
          </div>
          <Field label="Note" htmlFor="note-body">
            <Textarea
              id="note-body"
              value={draft.body}
              onChange={(event) =>
                setDraft((current) => ({ ...current, body: event.target.value }))
              }
              rows={9}
              placeholder="What needs remembering?"
            />
          </Field>
          <CheckboxField
            id="note-pinned"
            checked={draft.pinned}
            onChange={(pinned) => setDraft((current) => ({ ...current, pinned }))}
            label="Pin this note to the top"
          />
          <DialogFooter>
            <Button variant="quiet" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? "Saving…" : note ? "Save note" : "Add note"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function NotesPage() {
  const { data } = useStoryData();
  const [tagFilter, setTagFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Note | null>(null);

  const notes = data?.notes ?? [];
  const tags = useMemo(
    () =>
      Array.from(new Set(notes.flatMap((note) => note.tags))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [notes],
  );

  useEffect(() => {
    if (tagFilter !== "all" && !tags.includes(tagFilter)) setTagFilter("all");
  }, [tags, tagFilter]);

  const filtered = useMemo(
    () =>
      notes
        .filter((note) => tagFilter === "all" || note.tags.includes(tagFilter))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated),
    [notes, tagFilter],
  );

  if (!data) return null;

  const remove = async (note: Note) => {
    const confirmed = await confirmAction({
      title: `Delete “${note.title}”?`,
      description:
        "This note will be permanently removed. Wiki links naming it elsewhere may become broken.",
      confirmLabel: "Delete note",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await db.notes.delete(note.id);
      notify("Note deleted", "The notebook has been updated.");
    } catch {
      notify("Could not delete the note", "Nothing was deleted.", "error");
    }
  };

  return (
    <div className="notes page">
      <header className="page-head">
        <div>
          <p className="eyebrow">The notebook</p>
          <h1 className="page-title">Notes</h1>
          <p className="page-intro">
            Loose pages, pinned and tagged. Any [[Name]] here becomes a link to a
            character, note, or storyline.
          </p>
        </div>
        <p className="folio-mark" aria-hidden="true">
          VI
        </p>
      </header>

      <div className="list-toolbar">
        <div className="filter-group">
          <Select
            value={tagFilter}
            onValueChange={setTagFilter}
            ariaLabel="Filter notes by tag"
            options={[
              { value: "all", label: "All tags" },
              ...tags.map((tag) => ({ value: tag, label: tag })),
            ]}
            compact
          />
          {tagFilter !== "all" ? (
            <Button variant="quiet" size="sm" onClick={() => setTagFilter("all")}>
              Clear filter
            </Button>
          ) : null}
        </div>
        <div className="toolbar-right">
          <span className="result-count">
            {filtered.length} of {notes.length}
          </span>
          <Button
            variant="primary"
            size="sm"
            leading={<Plus size={15} strokeWidth={1.7} />}
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
          >
            New note
          </Button>
        </div>
      </div>

      {notes.length === 0 ? (
        <section className="empty-section">
          <h2 className="empty-title">The notebook is empty.</h2>
          <p className="empty-copy">
            Keep a name, a rule, a line of dialogue, or something the story must not
            forget.
          </p>
          <Button
            variant="primary"
            leading={<Plus size={16} strokeWidth={1.7} />}
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
          >
            Write the first note
          </Button>
        </section>
      ) : filtered.length === 0 ? (
        <section className="empty-section compact">
          <h2 className="empty-title">No notes with this tag.</h2>
          <Button variant="quiet" onClick={() => setTagFilter("all")}>
            Clear the filter
          </Button>
        </section>
      ) : (
        <div className="note-grid">
          {filtered.map((note) => (
            <article key={note.id} className={`note-card ${note.pinned ? "is-pinned" : ""}`}>
              <header className="note-head">
                <div>
                  {note.pinned ? (
                    <p className="note-pin">
                      <Pin size={13} strokeWidth={1.7} aria-hidden="true" /> Pinned
                    </p>
                  ) : (
                    <p className="note-date">
                      {new Date(note.updated).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </p>
                  )}
                  <h2 className="note-title">{note.title}</h2>
                </div>
                <div className="row-actions">
                  <IconButton
                    label={`Edit ${note.title}`}
                    onClick={() => {
                      setEditing(note);
                      setDialogOpen(true);
                    }}
                  >
                    <Pencil size={15} strokeWidth={1.6} />
                  </IconButton>
                  <IconButton
                    label={`Delete ${note.title}`}
                    onClick={() => void remove(note)}
                  >
                    <Trash2 size={15} strokeWidth={1.6} />
                  </IconButton>
                </div>
              </header>
              {note.tags.length ? (
                <div className="chip-row">
                  {note.tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className="chip chip-tag chip-button"
                      onClick={() => setTagFilter(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="note-preview">
                {note.body.trim() ? (
                  <WikiRichText text={note.body} />
                ) : (
                  <p className="muted-copy">This note is empty.</p>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <NoteDialog
        open={dialogOpen}
        projectId={data.project.id}
        note={editing}
        onClose={() => setDialogOpen(false)}
      />
    </div>
  );
}
