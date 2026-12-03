import { useLiveQuery } from "dexie-react-hooks";
import { BookOpen, CalendarDays, UserRound } from "lucide-react";
import { db } from "../db";
import { useUI } from "../store";
import type { Character, Note, Storyline } from "../types";
import { WikiRichText } from "./wiki";
import { Dialog, DialogContent, DialogHeader } from "./ui/dialog";

type EntityRecord =
  | { kind: "character"; record: Character }
  | { kind: "note"; record: Note }
  | { kind: "storyline"; record: Storyline }
  | null;

export function EntityDialog() {
  const entityDialog = useUI((state) => state.entityDialog);
  const closeEntity = useUI((state) => state.closeEntity);

  const data = useLiveQuery(async (): Promise<EntityRecord> => {
    if (!entityDialog) return null;
    if (entityDialog.kind === "character") {
      const record = await db.characters.get(entityDialog.id);
      return record ? { kind: "character", record } : null;
    }
    if (entityDialog.kind === "note") {
      const record = await db.notes.get(entityDialog.id);
      return record ? { kind: "note", record } : null;
    }
    const record = await db.storylines.get(entityDialog.id);
    return record ? { kind: "storyline", record } : null;
  }, [entityDialog?.kind, entityDialog?.id]);

  const relations = useLiveQuery(async () => {
    if (!data || data.kind !== "character") return new Map<string, string>();
    const all = await db.characters.where("projectId").equals(data.record.projectId).toArray();
    return new Map(all.map((character) => [character.id, character.name]));
  }, [data]);

  const open = Boolean(entityDialog);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) closeEntity();
      }}
    >
      {open ? (
        <DialogContent size="lg" className="entity-dialog">
          {data === undefined ? (
            <>
              <DialogHeader
                eyebrow="Archive"
                title="Opening the folio"
                description="Reading this entry from the local library."
              />
              <div className="dialog-loading" role="status">
                Opening the folio…
              </div>
            </>
          ) : data === null ? (
            <DialogHeader
              title="This folio is missing"
              description="The entry may have been deleted. Links to it will remain as broken links until a matching name is created."
              eyebrow="Archive"
            />
          ) : data.kind === "character" ? (
            <article className="entity-article">
              <header className="entity-header">
                <div className="entity-portrait-large" aria-hidden="true">
                  {data.record.portrait ? (
                    <img src={data.record.portrait} alt="" />
                  ) : (
                    <span>{data.record.name.trim().charAt(0).toUpperCase() || "?"}</span>
                  )}
                </div>
                <div>
                  <p className="eyebrow">
                    <UserRound size={13} aria-hidden="true" /> Character
                  </p>
                  <DialogHeader
                    title={data.record.name}
                    description={data.record.title || "A figure in this story."}
                  />
                  <dl className="entity-meta">
                    {data.record.race ? (
                      <div>
                        <dt>Race</dt>
                        <dd>{data.record.race}</dd>
                      </div>
                    ) : null}
                    {data.record.age ? (
                      <div>
                        <dt>Age</dt>
                        <dd>{data.record.age}</dd>
                      </div>
                    ) : null}
                    {data.record.sex ? (
                      <div>
                        <dt>Sex</dt>
                        <dd>{data.record.sex}</dd>
                      </div>
                    ) : null}
                  </dl>
                </div>
              </header>

              {data.record.powers.length ? (
                <section className="entity-section">
                  <h3 className="section-kicker">Powers</h3>
                  <div className="chip-row">
                    {data.record.powers.map((power) => (
                      <span key={power} className="chip">
                        {power}
                      </span>
                    ))}
                  </div>
                </section>
              ) : null}

              {data.record.relations.length ? (
                <section className="entity-section">
                  <h3 className="section-kicker">Relations</h3>
                  <ul className="entity-relations">
                    {data.record.relations.map((relation, index) => (
                      <li key={`${relation.targetId}-${index}`}>
                        <span className="relation-type">{relation.type}</span>
                        <span>{relations?.get(relation.targetId) ?? "Unknown figure"}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {data.record.lore ? (
                <section className="entity-section">
                  <h3 className="section-kicker">Lore</h3>
                  <div className="prose-copy">
                    <WikiRichText text={data.record.lore} />
                  </div>
                </section>
              ) : null}
            </article>
          ) : data.kind === "note" ? (
            <article className="entity-article">
              <DialogHeader
                eyebrow={data.record.pinned ? "Note · Pinned" : "Note"}
                title={data.record.title}
                description={`Last kept ${new Date(data.record.updated).toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}`}
              />
              {data.record.tags.length ? (
                <div className="chip-row">
                  {data.record.tags.map((tag) => (
                    <span key={tag} className="chip chip-tag">
                      {tag}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="prose-copy entity-note-body">
                {data.record.body.trim() ? (
                  <WikiRichText text={data.record.body} />
                ) : (
                  <p className="muted-copy">This note is empty.</p>
                )}
              </div>
            </article>
          ) : (
            <article className="entity-article">
              <DialogHeader
                eyebrow="Storyline"
                title={data.record.title}
                description={
                  <span className="entity-year">
                    <CalendarDays size={15} aria-hidden="true" />
                    {data.record.year}
                  </span>
                }
              />
              <div className="prose-copy entity-note-body">
                {data.record.description.trim() ? (
                  <WikiRichText text={data.record.description} />
                ) : (
                  <p className="muted-copy">No description has been written yet.</p>
                )}
              </div>
              <p className="entity-footnote">
                <BookOpen size={14} aria-hidden="true" /> A strand of the wider story.
              </p>
            </article>
          )}
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
