import {
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { db, logActivity, makeId } from "../../db";
import type { PowerCategory, PowerEntry, PowerSystem } from "../../types";
import { Button, IconButton } from "../ui/button";
import { confirmAction } from "../ui/confirm";
import { Dialog, DialogContent, DialogFooter, DialogHeader } from "../ui/dialog";
import { Field, Input, Textarea } from "../ui/field";
import { notify } from "../ui/toast";
import { useStoryData } from "./StoryData";

function accentColor(): string {
  if (typeof window === "undefined") return "#000000";
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue("--accent")
    .trim();
  return /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000";
}

function emptySystem(projectId: string): PowerSystem {
  return {
    id: `power-${projectId}`,
    projectId,
    systemName: "",
    systemDesc: "",
    categories: [],
    notes: [],
    updated: Date.now(),
  };
}

function blankCategory(): PowerCategory {
  return {
    id: makeId(),
    name: "New category",
    description: "",
    color: accentColor(),
    entries: [],
  };
}

function blankEntry(): PowerEntry {
  return {
    id: makeId(),
    name: "",
    subtitle: "",
    description: "",
    subEntries: "",
  };
}

function cloneSystem(system: PowerSystem | undefined, projectId: string): PowerSystem {
  if (!system) return emptySystem(projectId);
  return {
    ...system,
    categories: system.categories.map((category) => ({
      ...category,
      entries: category.entries.map((entry) => ({ ...entry })),
    })),
    notes: [...system.notes],
  };
}

function isSystemEmpty(system: PowerSystem | undefined): boolean {
  if (!system) return true;
  return (
    !system.systemName.trim() &&
    system.categories.length === 0 &&
    system.notes.length === 0
  );
}

function PowerEditor({
  open,
  projectId,
  system,
  onClose,
}: {
  open: boolean;
  projectId: string;
  system: PowerSystem | undefined;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<PowerSystem>(() => cloneSystem(system, projectId));
  const [nameError, setNameError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(cloneSystem(system, projectId));
    setNameError("");
  }, [open, system, projectId]);

  const setCategory = (categoryId: string, patch: Partial<PowerCategory>) => {
    setDraft((current) => ({
      ...current,
      categories: current.categories.map((category) =>
        category.id === categoryId ? { ...category, ...patch } : category,
      ),
    }));
  };

  const setEntry = (
    categoryId: string,
    entryId: string,
    patch: Partial<PowerEntry>,
  ) => {
    setDraft((current) => ({
      ...current,
      categories: current.categories.map((category) =>
        category.id === categoryId
          ? {
              ...category,
              entries: category.entries.map((entry) =>
                entry.id === entryId ? { ...entry, ...patch } : entry,
              ),
            }
          : category,
      ),
    }));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft.systemName.trim()) {
      setNameError("A system name is required to save.");
      return;
    }
    setSaving(true);
    const record: PowerSystem = {
      ...draft,
      id: draft.id || `power-${projectId}`,
      projectId,
      systemName: draft.systemName.trim(),
      systemDesc: draft.systemDesc,
      updated: Date.now(),
    };
    try {
      await db.powerSystems.put(record);
      void logActivity({
        projectId,
        kind: "power",
        action: "updated",
        entityId: record.id,
        title: record.systemName,
      }).catch(() => undefined);
      notify("Power system saved", "The rules of the world have been updated.");
      onClose();
    } catch {
      notify("Could not save the power system", "Nothing was changed.", "error");
    } finally {
      setSaving(false);
    }
  };

  const clear = async () => {
    if (!system) return;
    const confirmed = await confirmAction({
      title: `Clear “${system.systemName || "the power system"}”?`,
      description:
        "Every category, entry, sub-entry, and rule will be permanently removed. You can begin the system again afterwards.",
      confirmLabel: "Clear the system",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await db.powerSystems.delete(system.id);
      notify("Power system cleared", "The section is empty and ready to begin again.");
      onClose();
    } catch {
      notify("Could not clear the power system", "Nothing was removed.", "error");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent size="xl" className="power-dialog">
        <form onSubmit={save} className="dialog-form">
          <DialogHeader
            eyebrow="The rules of the world"
            title="Edit the power system"
            description="Build the system in memory, then save it whole. A name is required; everything else is optional."
          />

          <div className="form-grid">
            <Field label="System name" htmlFor="power-name" required error={nameError}>
              <Input
                id="power-name"
                value={draft.systemName}
                onChange={(event) => {
                  setDraft((current) => ({ ...current, systemName: event.target.value }));
                  if (nameError) setNameError("");
                }}
                placeholder="The Ash Tongue"
              />
            </Field>
          </div>
          <Field label="Description" htmlFor="power-desc">
            <Textarea
              id="power-desc"
              value={draft.systemDesc}
              onChange={(event) =>
                setDraft((current) => ({ ...current, systemDesc: event.target.value }))
              }
              rows={3}
              placeholder="What is magic here, and what does it cost?"
            />
          </Field>

          <div className="power-editor-section-head">
            <h3 className="section-kicker">Categories</h3>
            <Button
              variant="secondary"
              size="sm"
              leading={<Plus size={14} strokeWidth={1.7} />}
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  categories: [...current.categories, blankCategory()],
                }))
              }
            >
              Add category
            </Button>
          </div>

          {draft.categories.length === 0 ? (
            <p className="muted-copy">
              No categories yet. A category might be a school of power, a species, or a
              law of the world.
            </p>
          ) : (
            <div className="power-category-editors">
              {draft.categories.map((category, categoryIndex) => (
                <section key={category.id} className="power-category-editor">
                  <header className="power-category-editor-head">
                    <span className="category-index" aria-hidden="true">
                      {String(categoryIndex + 1).padStart(2, "0")}
                    </span>
                    <span
                      className="category-color-dot"
                      style={{ backgroundColor: category.color }}
                      aria-hidden="true"
                    />
                    <h4>{category.name || "Untitled category"}</h4>
                    <IconButton
                      label="Remove category"
                      onClick={() =>
                        setDraft((current) => ({
                          ...current,
                          categories: current.categories.filter(
                            (item) => item.id !== category.id,
                          ),
                        }))
                      }
                    >
                      <X size={16} strokeWidth={1.7} />
                    </IconButton>
                  </header>
                  <div className="form-grid power-category-fields">
                    <Field label="Category name" htmlFor={`category-name-${category.id}`}>
                      <Input
                        id={`category-name-${category.id}`}
                        value={category.name}
                        onChange={(event) =>
                          setCategory(category.id, { name: event.target.value })
                        }
                      />
                    </Field>
                    <Field label="Colour" htmlFor={`category-color-${category.id}`}>
                      <div className="color-field">
                        <input
                          id={`category-color-${category.id}`}
                          type="color"
                          value={category.color}
                          onChange={(event) =>
                            setCategory(category.id, { color: event.target.value })
                          }
                        />
                        <span>{category.color}</span>
                      </div>
                    </Field>
                  </div>
                  <Field label="Category description" htmlFor={`category-desc-${category.id}`}>
                    <Textarea
                      id={`category-desc-${category.id}`}
                      value={category.description}
                      onChange={(event) =>
                        setCategory(category.id, { description: event.target.value })
                      }
                      rows={2}
                    />
                  </Field>

                  <div className="power-entry-list">
                    {category.entries.map((entry, entryIndex) => (
                      <div key={entry.id} className="power-entry-editor">
                        <div className="power-entry-editor-head">
                          <span className="section-kicker">Entry {entryIndex + 1}</span>
                          <IconButton
                            label="Remove entry"
                            onClick={() =>
                              setCategory(category.id, {
                                entries: category.entries.filter(
                                  (item) => item.id !== entry.id,
                                ),
                              })
                            }
                          >
                            <X size={14} strokeWidth={1.7} />
                          </IconButton>
                        </div>
                        <div className="form-grid">
                          <Field label="Name" htmlFor={`entry-name-${entry.id}`}>
                            <Input
                              id={`entry-name-${entry.id}`}
                              value={entry.name}
                              onChange={(event) =>
                                setEntry(category.id, entry.id, {
                                  name: event.target.value,
                                })
                              }
                            />
                          </Field>
                          <Field label="Subtitle" htmlFor={`entry-sub-${entry.id}`}>
                            <Input
                              id={`entry-sub-${entry.id}`}
                              value={entry.subtitle}
                              onChange={(event) =>
                                setEntry(category.id, entry.id, {
                                  subtitle: event.target.value,
                                })
                              }
                            />
                          </Field>
                        </div>
                        <Field label="Description" htmlFor={`entry-desc-${entry.id}`}>
                          <Textarea
                            id={`entry-desc-${entry.id}`}
                            value={entry.description}
                            onChange={(event) =>
                              setEntry(category.id, entry.id, {
                                description: event.target.value,
                              })
                            }
                            rows={2}
                          />
                        </Field>
                        <Field
                          label="Sub-entries"
                          htmlFor={`entry-subs-${entry.id}`}
                          hint="Separate sub-entries with commas."
                        >
                          <Input
                            id={`entry-subs-${entry.id}`}
                            value={entry.subEntries}
                            onChange={(event) =>
                              setEntry(category.id, entry.id, {
                                subEntries: event.target.value,
                              })
                            }
                            placeholder="First mark, second mark, third mark"
                          />
                        </Field>
                      </div>
                    ))}
                    <Button
                      variant="quiet"
                      size="sm"
                      leading={<Plus size={14} strokeWidth={1.7} />}
                      onClick={() =>
                        setCategory(category.id, {
                          entries: [...category.entries, blankEntry()],
                        })
                      }
                    >
                      Add entry
                    </Button>
                  </div>
                </section>
              ))}
            </div>
          )}

          <div className="power-editor-section-head">
            <h3 className="section-kicker">Rules & notes</h3>
            <Button
              variant="secondary"
              size="sm"
              leading={<Plus size={14} strokeWidth={1.7} />}
              onClick={() =>
                setDraft((current) => ({ ...current, notes: [...current.notes, ""] }))
              }
            >
              Add rule
            </Button>
          </div>
          {draft.notes.length === 0 ? (
            <p className="muted-copy">No rules recorded.</p>
          ) : (
            <ol className="power-rule-editor-list">
              {draft.notes.map((rule, index) => (
                <li key={index}>
                  <span className="rule-index" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <Input
                    value={rule}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        notes: current.notes.map((item, itemIndex) =>
                          itemIndex === index ? event.target.value : item,
                        ),
                      }))
                    }
                    placeholder="A limit, a cost, an exception…"
                    aria-label={`Rule ${index + 1}`}
                  />
                  <IconButton
                    label="Remove rule"
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        notes: current.notes.filter((_, itemIndex) => itemIndex !== index),
                      }))
                    }
                  >
                    <X size={14} strokeWidth={1.7} />
                  </IconButton>
                </li>
              ))}
            </ol>
          )}

          <DialogFooter className="power-dialog-footer">
            {system ? (
              <Button
                variant="quiet"
                className="danger-text"
                onClick={() => void clear()}
              >
                Clear system
              </Button>
            ) : null}
            <span className="footer-spacer" />
            <Button variant="quiet" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? "Saving…" : "Save power system"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PowerSystemPage() {
  const { data } = useStoryData();
  const [editorOpen, setEditorOpen] = useState(false);

  const system = data?.powerSystem;
  const empty = isSystemEmpty(system);
  const rules = useMemo(
    () => (system?.notes ?? []).filter((note) => note.trim().length > 0),
    [system],
  );

  if (!data) return null;

  const clear = async () => {
    if (!system) return;
    const confirmed = await confirmAction({
      title: `Clear “${system.systemName || "the power system"}”?`,
      description:
        "Every category, entry, sub-entry, and rule will be permanently removed.",
      confirmLabel: "Clear the system",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await db.powerSystems.delete(system.id);
      notify("Power system cleared", "The section is empty again.");
    } catch {
      notify("Could not clear the power system", "Nothing was removed.", "error");
    }
  };

  return (
    <div className="power-system page">
      <header className="page-head">
        <div>
          <p className="eyebrow">The world's rules</p>
          <h1 className="page-title">Power System</h1>
          <p className="page-intro">
            The categories, costs, and limits that make the impossible feel governed.
          </p>
        </div>
        <p className="folio-mark" aria-hidden="true">
          VII
        </p>
      </header>

      {!system || empty ? (
        <section className="empty-section power-empty">
          <Sparkles size={30} strokeWidth={1.1} aria-hidden="true" />
          <h2 className="empty-title">No power system yet.</h2>
          <p className="empty-copy">
            Name the system, then give it categories, entries, and rules. It is kept
            with this project and can be hidden from navigation at any time.
          </p>
          <Button
            variant="primary"
            leading={<Pencil size={16} strokeWidth={1.7} />}
            onClick={() => setEditorOpen(true)}
          >
            Open the editor
          </Button>
        </section>
      ) : (
        <>
          <div className="list-toolbar power-toolbar">
            <span className="result-count">
              {system.categories.length}{" "}
              {system.categories.length === 1 ? "category" : "categories"} ·{" "}
              {system.notes.length} {system.notes.length === 1 ? "rule" : "rules"}
            </span>
            <div className="toolbar-right">
              <Button
                variant="quiet"
                size="sm"
                leading={<Trash2 size={14} strokeWidth={1.6} />}
                onClick={() => void clear()}
              >
                Clear system
              </Button>
              <Button
                variant="primary"
                size="sm"
                leading={<Pencil size={15} strokeWidth={1.7} />}
                onClick={() => setEditorOpen(true)}
              >
                Edit system
              </Button>
            </div>
          </div>

          <section className="power-hero">
            <p className="section-kicker">System</p>
            <h2 className="power-system-name">{system.systemName}</h2>
            {system.systemDesc ? (
              <p className="power-system-desc">{system.systemDesc}</p>
            ) : null}
          </section>

          <div className="power-categories">
            {system.categories.map((category, index) => (
              <section key={category.id} className="power-category">
                <header className="power-category-head">
                  <span className="category-index" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span
                    className="category-color-dot"
                    style={{ backgroundColor: category.color }}
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="power-category-name">{category.name}</h3>
                    {category.description ? (
                      <p className="power-category-desc">{category.description}</p>
                    ) : null}
                  </div>
                </header>
                {category.entries.length ? (
                  <div className="power-entry-grid">
                    {category.entries.map((entry) => {
                      const subs = entry.subEntries
                        .split(",")
                        .map((sub) => sub.trim())
                        .filter(Boolean);
                      return (
                        <article key={entry.id} className="power-entry">
                          <h4 className="power-entry-name">{entry.name || "Untitled"}</h4>
                          {entry.subtitle ? (
                            <p className="power-entry-subtitle">{entry.subtitle}</p>
                          ) : null}
                          {entry.description ? (
                            <p className="power-entry-desc">{entry.description}</p>
                          ) : null}
                          {subs.length ? (
                            <ul className="subentry-list">
                              {subs.map((sub) => (
                                <li key={sub}>{sub}</li>
                              ))}
                            </ul>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <p className="muted-copy">No entries in this category.</p>
                )}
              </section>
            ))}
          </div>

          <section className="power-rules">
            <h3 className="section-kicker">Rules & notes</h3>
            {rules.length ? (
              <ol>
                {rules.map((rule, index) => (
                  <li key={`${rule}-${index}`}>
                    <span className="rule-index" aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted-copy">No rules recorded.</p>
            )}
          </section>
        </>
      )}

      <PowerEditor
        open={editorOpen}
        projectId={data.project.id}
        system={system}
        onClose={() => setEditorOpen(false)}
      />
    </div>
  );
}
