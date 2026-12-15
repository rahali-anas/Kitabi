import {
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { db, logActivity, makeId } from "../../db";
import { useUI } from "../../store";
import type { Character } from "../../types";
import { Button, IconButton } from "../ui/button";
import { confirmAction } from "../ui/confirm";
import { Dialog, DialogContent, DialogFooter, DialogHeader } from "../ui/dialog";
import { Field, Input, Textarea } from "../ui/field";
import { Select } from "../ui/select";
import { notify } from "../ui/toast";
import { useStoryData } from "./StoryData";

interface CharacterDraft {
  name: string;
  title: string;
  age: string;
  sex: string;
  race: string;
  powers: string[];
  lore: string;
  portrait: string;
}

const EMPTY_DRAFT: CharacterDraft = {
  name: "",
  title: "",
  age: "",
  sex: "",
  race: "",
  powers: [],
  lore: "",
  portrait: "",
};

function CharacterDialog({
  open,
  projectId,
  character,
  onClose,
}: {
  open: boolean;
  projectId: string;
  character: Character | null;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<CharacterDraft>(EMPTY_DRAFT);
  const [powerInput, setPowerInput] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(
      character
        ? {
            name: character.name,
            title: character.title,
            age: character.age,
            sex: character.sex,
            race: character.race,
            powers: [...character.powers],
            lore: character.lore,
            portrait: character.portrait,
          }
        : EMPTY_DRAFT,
    );
    setPowerInput("");
    setErrors({});
  }, [open, character]);

  const update = <K extends keyof CharacterDraft>(key: K, value: CharacterDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    if (errors[key]) {
      setErrors((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
  };

  const addPower = () => {
    const value = powerInput.trim();
    if (!value) return;
    if (draft.powers.some((power) => power.toLocaleLowerCase() === value.toLocaleLowerCase())) {
      setPowerInput("");
      return;
    }
    update("powers", [...draft.powers, value]);
    setPowerInput("");
  };

  const handlePortrait = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      notify("That file is not an image", "Choose a PNG, JPEG, WebP, or GIF image.", "error");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      notify("The portrait is too large", "Please choose an image under 8 MB.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      update("portrait", typeof reader.result === "string" ? reader.result : "");
    };
    reader.onerror = () => {
      notify("Could not read the image", "The portrait was not changed.", "error");
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!draft.name.trim()) nextErrors.name = "A name is required.";
    if (!draft.race.trim()) nextErrors.race = "A race is required.";
    if (!draft.sex.trim()) nextErrors.sex = "A sex is required.";
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setSaving(true);
    const record: Character = {
      id: character?.id ?? makeId(),
      projectId,
      name: draft.name.trim(),
      title: draft.title.trim(),
      age: draft.age.trim(),
      sex: draft.sex.trim(),
      race: draft.race.trim(),
      powers: draft.powers,
      relations: character?.relations ?? [],
      lore: draft.lore,
      portrait: draft.portrait,
    };
    try {
      await db.characters.put(record);
      void logActivity({
        projectId,
        kind: "character",
        action: character ? "updated" : "created",
        entityId: record.id,
        title: record.name,
      }).catch(() => undefined);
      notify(
        character ? "Character updated" : "Character added",
        `“${record.name}” is now in the cast.`,
      );
      onClose();
    } catch (error) {
      notify(
        "Could not save the character",
        error instanceof Error ? error.message : "The cast is unchanged.",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent size="lg" className="character-dialog">
        <form onSubmit={handleSubmit} className="dialog-form">
          <DialogHeader
            eyebrow={character ? "Edit character" : "New character"}
            title={character ? character.name : "Add to the cast"}
            description="Only a name, race, and sex are required. Everything else is a note toward knowing them."
          />
          <div className="portrait-editor">
            <div className="portrait-preview" aria-hidden="true">
              {draft.portrait ? (
                <img src={draft.portrait} alt="" />
              ) : (
                <span>{draft.name.trim().charAt(0).toUpperCase() || "?"}</span>
              )}
            </div>
            <div className="portrait-actions">
              <p className="field-label">Portrait</p>
              <p className="field-hint">Stored inside this browser as an image.</p>
              <div className="portrait-buttons">
                <Button
                  variant="secondary"
                  size="sm"
                  leading={<ImagePlus size={14} strokeWidth={1.7} />}
                  onClick={() => fileRef.current?.click()}
                >
                  Choose image
                </Button>
                {draft.portrait ? (
                  <Button variant="quiet" size="sm" onClick={() => update("portrait", "")}>
                    Remove
                  </Button>
                ) : null}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="visually-hidden"
                aria-label="Upload character portrait"
                onChange={handlePortrait}
              />
            </div>
          </div>

          <div className="form-grid">
            <Field label="Name" htmlFor="character-name" required error={errors.name}>
              <Input
                id="character-name"
                value={draft.name}
                onChange={(event) => update("name", event.target.value)}
                autoFocus
                autoComplete= "off"
              />
            </Field>
            <Field label="Title or role" htmlFor="character-title">
              <Input
                id="character-title"
                value={draft.title}
                onChange={(event) => update("title", event.target.value)}
                placeholder="The quiet heir"
                autoComplete= "off"
              />
            </Field>
            <Field label="Age" htmlFor="character-age">
              <Input
                id="character-age"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={draft.age}
                onChange={(event) => update("age", event.target.value.replace(/\D/g, ""))}
                placeholder="22"
                autoComplete= "off"
              />
            </Field>
            <Field label="Sex" htmlFor="character-sex" required error={errors.sex}>
              <Input
                id="character-sex"
                value={draft.sex}
                onChange={(event) => update("sex", event.target.value)}
                list="character-sex-options"
                autoComplete= "off"
              />
            </Field>
            <Field label="Race" htmlFor="character-race" required error={errors.race}>
              <Input
                id="character-race"
                value={draft.race}
                onChange={(event) => update("race", event.target.value)}
                list="character-race-options"
                autoComplete= "off"
              />
            </Field>
          </div>

          <div className="field">
            <span className="field-label">Powers</span>
            <div className="chip-input-row">
              <Input
                value={powerInput}
                onChange={(event) => setPowerInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addPower();
                  }
                }}
                placeholder="Name a power and press Enter"
                aria-label="Add a power"
                autoComplete= "off"
              />
              <Button variant="secondary" onClick={addPower}>
                Add
              </Button>
            </div>
            {draft.powers.length ? (
              <div className="chip-row">
                {draft.powers.map((power) => (
                  <span key={power} className="chip">
                    {power}
                    <button
                      type="button"
                      aria-label={`Remove ${power}`}
                      className="chip-remove"
                      onClick={() =>
                        update(
                          "powers",
                          draft.powers.filter((value) => value !== power),
                        )
                      }
                    >
                      <X size={12} strokeWidth={1.8} />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="field-hint">No powers recorded.</p>
            )}
          </div>

          <Field label="Lore" htmlFor="character-lore">
            <Textarea
              id="character-lore"
              value={draft.lore}
              onChange={(event) => update("lore", event.target.value)}
              rows={5}
              placeholder="History, manner, contradictions — the things a summary cannot hold. [[Wiki links]] work here."
            />
          </Field>

          <DialogFooter>
            <Button variant="quiet" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {existingLabel(character, saving)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function existingLabel(character: Character | null, saving: boolean): string {
  if (saving) return "Saving…";
  return character ? "Save character" : "Add character";
}

export function CharactersPage() {
  const { data } = useStoryData();
  const [sexFilter, setSexFilter] = useState("all");
  const [raceFilter, setRaceFilter] = useState("all");
  const [sort, setSort] = useState("name-asc");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Character | null>(null);
  const setSection = useUI((state) => state.setStorySection);

  const characters = data?.characters ?? [];
  const sexes = useMemo(
    () =>
      Array.from(new Set(characters.map((character) => character.sex).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b),
      ),
    [characters],
  );
  const races = useMemo(
    () =>
      Array.from(new Set(characters.map((character) => character.race).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b),
      ),
    [characters],
  );

  useEffect(() => {
    if (sexFilter !== "all" && !sexes.includes(sexFilter)) setSexFilter("all");
    if (raceFilter !== "all" && !races.includes(raceFilter)) setRaceFilter("all");
  }, [sexes, races, sexFilter, raceFilter]);

  const filtered = useMemo(() => {
    const list = characters.filter(
      (character) =>
        (sexFilter === "all" || character.sex === sexFilter) &&
        (raceFilter === "all" || character.race === raceFilter),
    );
    return list.sort((a, b) => {
      const nameCompare = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      return sort === "name-desc" ? -nameCompare : nameCompare;
    });
  }, [characters, sexFilter, raceFilter, sort]);

  if (!data) return null;

  const removeCharacter = async (character: Character) => {
    const confirmed = await confirmAction({
      title: `Remove “${character.name}” from the cast?`,
      description:
        "The character record will be permanently deleted. Any wiki links naming them will become broken links until the name is created again.",
      confirmLabel: "Remove character",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await db.characters.delete(character.id);
      notify("Character removed", `“${character.name}” is no longer in the cast.`);
    } catch {
      notify("Could not remove the character", "Nothing was deleted.", "error");
    }
  };

  const activeFilters = sexFilter !== "all" || raceFilter !== "all";

  return (
    <div className="characters page">
      <header className="page-head">
        <div>
          <p className="eyebrow">⠛⠁⠽</p>
          <h1 className="page-title">Characters</h1>
          <p className="page-intro">
            The people who carry the story. Names here resolve wiki links across the
            whole manuscript.
          </p>
        </div>
        <p className="folio-mark" aria-hidden="true">
          IV
        </p>
      </header>

      <div className="list-toolbar">
        <div className="filter-group">
          <Select
            value={sexFilter}
            onValueChange={setSexFilter}
            ariaLabel="Filter by sex"
            options={[
              { value: "all", label: "All sexes" },
              ...sexes.map((sex) => ({ value: sex, label: sex })),
            ]}
            compact
          />
          <Select
            value={raceFilter}
            onValueChange={setRaceFilter}
            ariaLabel="Filter by race"
            options={[
              { value: "all", label: "All races" },
              ...races.map((race) => ({ value: race, label: race })),
            ]}
            compact
          />
          <Select
            value={sort}
            onValueChange={setSort}
            ariaLabel="Sort characters"
            options={[
              { value: "name-asc", label: "Name A–Z" },
              { value: "name-desc", label: "Name Z–A" },
            ]}
            compact
          />
          {activeFilters ? (
            <Button
              variant="quiet"
              size="sm"
              onClick={() => {
                setSexFilter("all");
                setRaceFilter("all");
              }}
            >
              Clear filters
            </Button>
          ) : null}
        </div>
        <div className="toolbar-right">
          <span className="result-count">
            {filtered.length} Total Characters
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
            New character
          </Button>
        </div>
      </div>

      {characters.length === 0 ? (
        <section className="empty-section">
          <UserRound size={28} strokeWidth={1.2} aria-hidden="true" />
          <h2 className="empty-title">No one has walked in yet.</h2>
          <p className="empty-copy">
            Add a character and their name becomes a living link in the manuscript.
          </p>
          <Button
            variant="primary"
            leading={<Plus size={16} strokeWidth={1.7} />}
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
          >
            Add the first character
          </Button>
        </section>
      ) : filtered.length === 0 ? (
        <section className="empty-section compact">
          <h2 className="empty-title">No one answers these filters.</h2>
          <p className="empty-copy">Clear the filters to see the whole cast.</p>
          <Button
            variant="quiet"
            onClick={() => {
              setSexFilter("all");
              setRaceFilter("all");
            }}
          >
            Clear filters
          </Button>
        </section>
      ) : (
        <ul className="character-list">
          {filtered.map((character, index) => (
            <li key={character.id} className="character-row">
            <div className="character-up">
              <span className="character-index" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
                            <div className="row-actions">
                <IconButton
                  label={`Edit ${character.name}`}
                  onClick={() => {
                    setEditing(character);
                    setDialogOpen(true);
                  }}
                >
                  <Pencil size={16} strokeWidth={1.6} />
                </IconButton>
                <IconButton
                  label={`Remove ${character.name}`}
                  onClick={() => void removeCharacter(character)}
                >
                  <Trash2 size={16} strokeWidth={1.6} />
                </IconButton>
              </div>
            </div>
              <div className="character-portrait" aria-hidden="true">
                {character.portrait ? (
                  <img src={character.portrait} alt="" />
                ) : (
                  <span>{character.name.trim().charAt(0).toUpperCase() || "?"}</span>
                )}
              </div>
              <div className="character-identity">
                <h2 className="character-name">{character.name}</h2>
                <p className="character-title">{character.title || "No title recorded"}</p>
              </div>
              <dl className="character-facts">
                <div className="facts">
                  <dt>Race</dt>
                  <dd>{character.race || "—"}</dd>
                </div>
                <div className="facts">
                  <dt>Age</dt>
                  <dd>{character.age || "—"}</dd>
                </div>
                <div className="facts">
                  <dt>Sex</dt>
                  <dd>{character.sex || "—"}</dd>
                </div>
              </dl>
              <div className="character-powers">
                {character.powers.length ? (
                  <div className="chip-row">
                    {character.powers.slice(0, 4).map((power) => (
                      <span key={power} className="chip chip-small">
                        {power}
                      </span>
                    ))}
                    {character.powers.length > 4 ? (
                      <span className="chip chip-small chip-more">
                        +{character.powers.length - 4}
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <span className="muted-copy">No powers</span>
                )}
              </div>

            </li>
          ))}
        </ul>
      )}

      <datalist id="character-sex-options">
        {sexes.map((sex) => (
          <option key={sex} value={sex} />
        ))}
      </datalist>
      <datalist id="character-race-options">
        {races.map((race) => (
          <option key={race} value={race} />
        ))}
      </datalist>

      <CharacterDialog
        open={dialogOpen}
        projectId={data.project.id}
        character={editing}
        onClose={() => setDialogOpen(false)}
      />

      <p className="page-footnote">
        <button
          type="button"
          className="text-link"
          onClick={() => setSection("manuscript")}
        >
          Return to the manuscript
        </button>
      </p>
    </div>
  );
}
