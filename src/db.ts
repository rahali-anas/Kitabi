import Dexie, { type Table } from "dexie";
import type {
  Chapter,
  Character,
  JournalEntry,
  MediaAsset,
  Note,
  PowerSystem,
  Project,
  ProjectType,
  Storyline,
} from "./types";

export const DB_NAME = "StoryWorkstation";
export const JOURNAL_TITLE = "__kitabi_journal__";

export class KitabiDatabase extends Dexie {
  projects!: Table<Project, string>;
  chapters!: Table<Chapter, string>;
  characters!: Table<Character, string>;
  storylines!: Table<Storyline, string>;
  notes!: Table<Note, string>;
  mediaAssets!: Table<MediaAsset, string>;
  powerSystems!: Table<PowerSystem, string>;
  journalEntries!: Table<JournalEntry, string>;

  constructor() {
    super(DB_NAME);

    this.version(1).stores({
      projects: "id, type, updatedAt, createdAt",
      chapters: "id, projectId, order, updatedAt, [projectId+order]",
      characters: "id, projectId, name",
      storylines: "id, projectId, year",
      notes: "id, projectId, updatedAt",
      mediaAssets: "id, projectId, type",
      powerSystems: "id, projectId",
      journalEntries: "id, projectId, date, updatedAt, [projectId+date]",
    });

    // Version 2 is a content-preserving backfill. It adds defaults to records
    // written by early builds and never deletes a row.
    this.version(2)
      .stores({
        projects: "id, type, updatedAt, createdAt",
        chapters: "id, projectId, order, updatedAt, [projectId+order]",
        characters: "id, projectId, name",
        storylines: "id, projectId, year",
        notes: "id, projectId, updatedAt",
        mediaAssets: "id, projectId, type",
        powerSystems: "id, projectId",
        journalEntries: "id, projectId, date, updatedAt, [projectId+date]",
      })
      .upgrade(async (tx) => {
        await tx
          .table<Project>("projects")
          .toCollection()
          .modify((project) => {
            if (typeof project.hasPowerSystem !== "boolean") {
              project.hasPowerSystem = project.type === "story";
            }
            project.createdAt ??= project.updatedAt ?? Date.now();
            project.updatedAt ??= project.createdAt;
          });

        await tx
          .table<Chapter>("chapters")
          .toCollection()
          .modify((chapter) => {
            chapter.mentionedChars ??= [];
            chapter.snapshots ??= [];
            chapter.status ??= "draft";
            chapter.order ??= 0;
            chapter.created ??= chapter.updated ?? Date.now();
            chapter.updated ??= chapter.created;
            chapter.body ??= "[]";
          });

        await tx
          .table<Character>("characters")
          .toCollection()
          .modify((character) => {
            character.powers ??= [];
            character.relations ??= [];
            character.lore ??= "";
            character.portrait ??= "";
            character.age ??= "";
            character.title ??= "";
          });

        await tx
          .table<Storyline>("storylines")
          .toCollection()
          .modify((storyline) => {
            storyline.mentionedChars ??= [];
            storyline.description ??= "";
            storyline.year ??= new Date().getFullYear();
          });

        await tx
          .table<Note>("notes")
          .toCollection()
          .modify((note) => {
            note.tags ??= [];
            note.pinned ??= false;
            note.body ??= "";
            note.created ??= note.updated ?? Date.now();
            note.updated ??= note.created;
          });
      });
  }
}

export const db = new KitabiDatabase();

export function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function ensureSeedProject(): Promise<Project> {
  return db.transaction("rw", db.projects, async () => {
    const count = await db.projects.count();
    if (count > 0) {
      const existing = await db.projects.orderBy("updatedAt").last();
      if (existing) return existing;
    }
    const timestamp = Date.now();
    const project: Project = {
      id: makeId(),
      name: "My First Project",
      type: "story",
      hasPowerSystem: true,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await db.projects.add(project);
    return project;
  });
}

export async function createProject(
  name: string,
  type: ProjectType,
  hasPowerSystem: boolean,
): Promise<Project> {
  const timestamp = Date.now();
  const project: Project = {
    id: makeId(),
    name: name.trim(),
    type,
    hasPowerSystem: type === "story" ? hasPowerSystem : false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await db.projects.add(project);
  return project;
}

export async function stampProjectOpened(projectId: string): Promise<void> {
  await db.projects.update(projectId, { updatedAt: Date.now() });
}

export async function renameProject(projectId: string, name: string): Promise<void> {
  // updatedAt represents the last time the volume was opened, not the last edit.
  await db.projects.update(projectId, { name: name.trim() });
}

export async function setProjectPowerSystem(
  projectId: string,
  enabled: boolean,
): Promise<void> {
  await db.projects.update(projectId, { hasPowerSystem: enabled });
}

export async function deleteProjectCascade(projectId: string): Promise<void> {
  await db.transaction(
    "rw",
    [
      db.projects,
      db.chapters,
      db.characters,
      db.storylines,
      db.notes,
      db.powerSystems,
      db.journalEntries,
      db.mediaAssets,
    ],
    async () => {
      await Promise.all([
        db.chapters.where("projectId").equals(projectId).delete(),
        db.characters.where("projectId").equals(projectId).delete(),
        db.storylines.where("projectId").equals(projectId).delete(),
        db.notes.where("projectId").equals(projectId).delete(),
        db.powerSystems.where("projectId").equals(projectId).delete(),
        db.journalEntries.where("projectId").equals(projectId).delete(),
        db.mediaAssets.where("projectId").equals(projectId).delete(),
      ]);
      await db.projects.delete(projectId);
    },
  );
}

export async function createChapter(projectId: string, title = "Untitled chapter"): Promise<Chapter> {
  return db.transaction("rw", db.chapters, async () => {
    const existing = await db.chapters.where("projectId").equals(projectId).toArray();
    const order = existing.reduce((max, chapter) => Math.max(max, chapter.order), -1) + 1;
    const timestamp = Date.now();
    const chapter: Chapter = {
      id: makeId(),
      projectId,
      title,
      body: "[]",
      order,
      status: "draft",
      mentionedChars: [],
      snapshots: [],
      created: timestamp,
      updated: timestamp,
    };
    await db.chapters.add(chapter);
    return chapter;
  });
}

export async function saveChapter(
  chapterId: string,
  patch: Partial<
    Pick<Chapter, "title" | "body" | "status" | "mentionedChars" | "snapshots">
  >,
): Promise<void> {
  await db.chapters.update(chapterId, {
    ...patch,
    updated: Date.now(),
  });
}

export interface ReorderItem {
  id: string;
  order: number;
}

export async function persistChapterOrder(items: ReorderItem[]): Promise<void> {
  await db.transaction("rw", db.chapters, async () => {
    await Promise.all(
      items.map((item) => db.chapters.update(item.id, { order: item.order })),
    );
  });
}

export async function deleteChapter(chapterId: string): Promise<void> {
  await db.chapters.delete(chapterId);
}

export function journalChapterId(projectId: string): string {
  return `journal:${projectId}`;
}

export function diaryEntryId(projectId: string, date: string): string {
  return `diary-entry:${projectId}:${date}`;
}

/**
 * Returns the diary page for a given local date, creating a blank one on first
 * visit. A day's page is never overwritten when it already exists.
 */
export async function ensureDiaryEntry(
  projectId: string,
  date = localDateKey(),
): Promise<JournalEntry> {
  return db.transaction("rw", db.journalEntries, async () => {
    const existing = await db.journalEntries
      .where("[projectId+date]")
      .equals([projectId, date])
      .first();
    if (existing) return existing;

    const timestamp = Date.now();
    const entry: JournalEntry = {
      id: diaryEntryId(projectId, date),
      projectId,
      date,
      body: "[]",
      updated: timestamp,
    };
    await db.journalEntries.add(entry);
    return entry;
  });
}

export async function saveDiaryEntry(entryId: string, body: string): Promise<void> {
  await db.journalEntries.update(entryId, { body, updated: Date.now() });
}

export function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatJournalDate(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year, (month ?? 1) - 1, day ?? 1);
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

export function journalDateHeadingBlock(dateKey: string): Record<string, unknown> {
  return {
    id: `journal-heading-${dateKey}`,
    type: "heading",
    props: { level: 2, textAlignment: "left", backgroundColor: "default", textColor: "default" },
    content: [{ type: "text", text: formatJournalDate(dateKey), styles: {} }],
    children: [],
  };
}

export function journalPageParagraphBlock(dateKey: string): Record<string, unknown> {
  return {
    id: `journal-page-${dateKey}`,
    type: "paragraph",
    props: { textAlignment: "left", backgroundColor: "default", textColor: "default" },
    content: [],
    children: [],
  };
}

function parseBodyBlocks(body: string): Record<string, unknown>[] {
  try {
    const parsed = JSON.parse(body);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export interface JournalReady {
  chapter: Chapter;
  date: string;
}

/**
 * Returns the single continuous journal record for a project, creating it on
 * first use. When the calendar day has changed, a dated heading is appended and
 * a matching JournalEntry is recorded.
 */
export async function ensureJournalChapter(projectId: string): Promise<JournalReady> {
  return db.transaction(
    "rw",
    [db.chapters, db.journalEntries],
    async () => {
      const id = journalChapterId(projectId);
      const today = localDateKey();
      const timestamp = Date.now();
      let chapter = await db.chapters.get(id);
      const entries = await db.journalEntries
        .where("projectId")
        .equals(projectId)
        .toArray();
      entries.sort((a, b) => a.date.localeCompare(b.date));
      const latest = entries.length ? entries[entries.length - 1].date : null;

      if (!chapter) {
        const blocks = [
          journalDateHeadingBlock(today),
          journalPageParagraphBlock(today),
        ];
        const body = JSON.stringify(blocks);
        chapter = {
          id,
          projectId,
          title: JOURNAL_TITLE,
          body,
          order: 0,
          status: "draft",
          mentionedChars: [],
          snapshots: [],
          created: timestamp,
          updated: timestamp,
        };
        await db.chapters.add(chapter);
        await db.journalEntries.put({
          id: `journal-entry:${projectId}:${today}`,
          projectId,
          date: today,
          body,
          updated: timestamp,
        });
        return { chapter, date: today };
      }

      if (latest !== today) {
        const blocks = parseBodyBlocks(chapter.body);
        if (!blocks.some((block) => block.id === `journal-heading-${today}`)) {
          blocks.push(journalDateHeadingBlock(today), journalPageParagraphBlock(today));
        }
        chapter = {
          ...chapter,
          body: JSON.stringify(blocks),
          updated: timestamp,
        };
        await db.chapters.put(chapter);
        await db.journalEntries.put({
          id: `journal-entry:${projectId}:${today}`,
          projectId,
          date: today,
          body: chapter.body,
          updated: timestamp,
        });
      }

      return { chapter, date: today };
    },
  );
}

export async function saveJournal(
  projectId: string,
  chapterId: string,
  body: string,
  date: string,
): Promise<void> {
  const timestamp = Date.now();
  await db.transaction("rw", [db.chapters, db.journalEntries], async () => {
    await db.chapters.update(chapterId, { body, updated: timestamp });
    await db.journalEntries.put({
      id: `journal-entry:${projectId}:${date}`,
      projectId,
      date,
      body,
      updated: timestamp,
    });
  });
}

export async function recordNewJournalDay(
  projectId: string,
  chapterId: string,
  body: string,
  date: string,
): Promise<void> {
  await db.transaction("rw", [db.chapters, db.journalEntries], async () => {
    const timestamp = Date.now();
    await db.chapters.update(chapterId, { body, updated: timestamp });
    await db.journalEntries.put({
      id: `journal-entry:${projectId}:${date}`,
      projectId,
      date,
      body,
      updated: timestamp,
    });
  });
}
