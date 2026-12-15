import { ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { db, logActivity, makeId } from "../../db";
import type { Storyline } from "../../types";
import { WikiRichText } from "../wiki";
import { Button, IconButton } from "../ui/button";
import { confirmAction } from "../ui/confirm";
import { Dialog, DialogContent, DialogFooter, DialogHeader } from "../ui/dialog";
import { Field, Input, Textarea } from "../ui/field";
import { notify } from "../ui/toast";
import { useStoryData } from "./StoryData";

interface StorylineDraft {
  title: string;
  year: string;
  description: string;
}

function StorylineDialog({
  open,
  projectId,
  storyline,
  onClose,
}: {
  open: boolean;
  projectId: string;
  storyline: Storyline | null;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<StorylineDraft>({
    title: "",
    year: String(new Date().getFullYear()),
    description: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(
      storyline
        ? {
            title: storyline.title,
            year: String(storyline.year),
            description: storyline.description,
          }
        : {
            title: "",
            year: String(new Date().getFullYear()),
            description: "",
          },
    );
    setErrors({});
  }, [open, storyline]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!draft.title.trim()) nextErrors.title = "A title is required.";
    const year = Number.parseInt(draft.year, 10);
    if (!Number.isFinite(year)) nextErrors.year = "A year is required.";
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setSaving(true);
    const record: Storyline = {
      id: storyline?.id ?? makeId(),
      projectId,
      title: draft.title.trim(),
      year,
      description: draft.description,
      mentionedChars: storyline?.mentionedChars ?? [],
    };
    try {
      await db.storylines.put(record);
      void logActivity({
        projectId,
        kind: "storyline",
        action: storyline ? "updated" : "created",
        entityId: record.id,
        title: record.title,
      }).catch(() => undefined);
      notify(
        storyline ? "Storyline updated" : "Storyline added",
        `“${record.title}” is now on the timeline.`,
      );
      onClose();
    } catch {
      notify("Could not save the storyline", "Nothing was changed.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent size="md">
        <form onSubmit={handleSubmit} className="dialog-form">
          <DialogHeader
            eyebrow={storyline ? "Edit storyline" : "New storyline"}
            title={storyline ? storyline.title : "Add a thread"}
            description="A storyline is a strand of the story tied to a year. Descriptions accept [[wiki links]]."
          />
          <div className="form-grid">
            <Field label="Title" htmlFor="storyline-title" required error={errors.title}>
              <Input
                id="storyline-title"
                value={draft.title}
                onChange={(event) => {
                  setDraft((current) => ({ ...current, title: event.target.value }));
                  if (errors.title) setErrors((current) => ({ ...current, title: "" }));
                }}
                autoFocus
              />
            </Field>
            <Field label="Year" htmlFor="storyline-year" required error={errors.year}>
              <Input
                id="storyline-year"
                type="number"
                value={draft.year}
                onChange={(event) => {
                  setDraft((current) => ({ ...current, year: event.target.value }));
                  if (errors.year) setErrors((current) => ({ ...current, year: "" }));
                }}
              />
            </Field>
          </div>
          <Field label="Description" htmlFor="storyline-description">
            <Textarea
              id="storyline-description"
              value={draft.description}
              onChange={(event) =>
                setDraft((current) => ({ ...current, description: event.target.value }))
              }
              rows={7}
              placeholder="What turns in this thread? Use [[Name]] to tie it to the cast."
            />
          </Field>
          <DialogFooter>
            <Button variant="quiet" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? "Saving…" : storyline ? "Save storyline" : "Add storyline"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function StorylinesPage() {
  const { data } = useStoryData();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Storyline | null>(null);

  const storylines = useMemo(
    () =>
      [...(data?.storylines ?? [])].sort(
        (a, b) => b.year - a.year || a.title.localeCompare(b.title),
      ),
    [data],
  );

  if (!data) return null;

  const toggle = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const remove = async (storyline: Storyline) => {
    const confirmed = await confirmAction({
      title: `Delete “${storyline.title}”?`,
      description:
        "This storyline will be permanently removed. Wiki links naming it may become broken. The manuscript itself is not changed.",
      confirmLabel: "Delete storyline",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await db.storylines.delete(storyline.id);
      notify("Storyline deleted", "The thread has been removed from the timeline.");
    } catch {
      notify("Could not delete the storyline", "Nothing was deleted.", "error");
    }
  };

  return (
    <div className="storylines page">
      <header className="page-head">
        <div>
          <p className="eyebrow">⠛⠁⠽</p>
          <h1 className="page-title">Storylines</h1>
          <p className="page-intro">
            The story read by year, newest first. Open a thread to see how its links
            resolve across the cast and notes.
          </p>
        </div>
        <p className="folio-mark" aria-hidden="true">
          V
        </p>
      </header>

      <div className="list-toolbar">
        <span className="result-count">
          {storylines.length} {storylines.length === 1 ? "thread" : "threads"}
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
          New storyline
        </Button>
      </div>

      {storylines.length === 0 ? (
        <section className="empty-section">
          <h2 className="empty-title">No threads yet.</h2>
          <p className="empty-copy">
            Add a year and a title to begin tracing the story across time.
          </p>
          <Button
            variant="primary"
            leading={<Plus size={16} strokeWidth={1.7} />}
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
          >
            Add the first storyline
          </Button>
        </section>
      ) : (
        <ol className="timeline">
          
          {storylines.map((storyline) => {
            const isOpen = expanded.has(storyline.id);            
            return (
              <li key={storyline.id} className={`timeline-row ${isOpen ? "is-open" : ""}`}>
                <div className="timeline-year" aria-hidden="true">
                  Year {storyline.year}
                  <div className="timeline-actions">
                        <Button
                          variant="quiet"
                          size="sm"
                          leading={<Pencil size={14} strokeWidth={1.6} />}
                          onClick={() => {
                            setEditing(storyline);
                            setDialogOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="quiet"
                          size="sm"
                          leading={<Trash2 size={14} strokeWidth={1.6} />}
                          onClick={() => void remove(storyline)}
                        >
                          Delete
                        </Button>

                      </div>
                  </div>
                <div className="timeline-body">
                  <button
                    type="button"
                    className="timeline-toggle"
                    onClick={() => toggle(storyline.id)}
                    aria-expanded={isOpen}
                    aria-controls={`storyline-${storyline.id}`}                    
                  >
                    <span className="timeline-title">{storyline.title}</span>
                    <ChevronDown
                      size={17}
                      strokeWidth={1.5}
                      className="timeline-chevron"
                      aria-hidden="true"
                    />
                  </button>
                  
                  <div 
                    className="timeline-expanded" 
                    id={`storyline-${storyline.id}`}
                    aria-hidden={!isOpen}
                  >
                    <div>
                      <div className="prose-copy">
                        {storyline.description.trim() ? (
                          <WikiRichText text={storyline.description} />
                        ) : (
                          <p className="muted-copy">This thread has no description yet.</p>
                        )}
                      </div>
                      
                    </div>
                  </div>
                  <div className="timeline-actions">
                    {isOpen && (
                        <Button
                          variant="quiet"
                          size="sm"
                          leading={<Pencil size={14} strokeWidth={1.6} />}
                          onClick={() => {
                            setEditing(storyline);
                            setDialogOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                    )}
                        {isOpen && (
                        <Button
                          variant="quiet"
                          size="sm"
                          leading={<Trash2 size={14} strokeWidth={1.6} />}
                          onClick={() => void remove(storyline)}
                        >
                          Delete
                        </Button>
                        )}
                        {isOpen && (
                          <Button
                            variant="quiet"
                            size="sm"
                            leading={<ChevronUp size={14} strokeWidth={1.6} />}
                            onClick={() => toggle(storyline.id)}
                          >
                            Close
                          </Button>
                        )}
                      </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <StorylineDialog
        open={dialogOpen}
        projectId={data.project.id}
        storyline={editing}
        onClose={() => setDialogOpen(false)}
      />
    </div>
  );
}