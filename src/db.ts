import Dexie, { type Table } from "dexie";
import { chapterWordCount, journalWordCount } from "./lib/text";
import type {
  ActivityAction,
  ActivityEvent,
  ActivityKind,
  Chapter,
  Character,
  JournalEntry,
  MediaAsset,
  Note,
  PowerSystem,
  Project,
  ProjectType,
  SettingRow,
  Storyline,
} from "./types";

export const DB_NAME = "StoryWorkstation";
export const JOURNAL_TITLE = "__kitabi_journal__";

/** How long consecutive saves of one record collapse into a single calendar entry. */
export const ACTIVITY_MERGE_WINDOW_MS = 10 * 60 * 1000;

export const WORD_GOAL_KEY = "wordGoal";
export const DEFAULT_WORD_GOAL = 500;
export const MIN_WORD_GOAL = 50;
export const MAX_WORD_GOAL = 20_000;

export class KitabiDatabase extends Dexie {
  projects!: Table<Project, string>;
  chapters!: Table<Chapter, string>;
  characters!: Table<Character, string>;
  storylines!: Table<Storyline, string>;
  notes!: Table<Note, string>;
  mediaAssets!: Table<MediaAsset, string>;
  powerSystems!: Table<PowerSystem, string>;
  journalEntries!: Table<JournalEntry, string>;
  activity!: Table<ActivityEvent, string>;
  settings!: Table<SettingRow, string>;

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

    // Version 3 adds the writing calendar's activity log and the word-goal
    // setting. Existing work is imported so the calendar is not empty on the
    // first visit; imported rows never claim words that cannot be proven, and
    // nothing in the older tables is touched.
    this.version(3)
      .stores({
        projects: "id, type, updatedAt, createdAt",
        chapters: "id, projectId, order, updatedAt, [projectId+order]",
        characters: "id, projectId, name",
        storylines: "id, projectId, year",
        notes: "id, projectId, updatedAt",
        mediaAssets: "id, projectId, type",
        powerSystems: "id, projectId",
        journalEntries: "id, projectId, date, updatedAt, [projectId+date]",
        activity:
          "id, projectId, date, ts, entityId, kind, [projectId+date], [entityId+ts]",
        settings: "id",
      })
      .upgrade(async (tx) => {
        const alreadyLogged = await tx.table<ActivityEvent>("activity").count();
        if (alreadyLogged > 0) return;

        const projects = await tx.table<Project>("projects").toArray();
        const projectTypes = new Map(projects.map((project) => [project.id, project.type]));
        const rows: ActivityEvent[] = [];
        const push = (event: Omit<ActivityEvent, "id" | "date">) => {
          rows.push({
            ...event,
            id: makeId(),
            date: localDateKey(new Date(event.ts)),
          });
        };

        for (const chapter of await tx.table<Chapter>("chapters").toArray()) {
          if (chapter.title === JOURNAL_TITLE) continue;
          if (!Number.isFinite(chapter.updated)) continue;
          push({
            projectId: chapter.projectId,
            kind: "chapter",
            action: "updated",
            entityId: chapter.id,
            title: chapter.title || "Untitled chapter",
            words: 0,
            ts: chapter.updated,
            backfilled: true,
          });
        }

        const entries = await tx.table<JournalEntry>("journalEntries").toArray();
        entries.sort(
          (a, b) =>
            a.projectId.localeCompare(b.projectId) || a.date.localeCompare(b.date),
        );
        const journalTotals = new Map<string, number>();
        for (const entry of entries) {
          const ts = Number.isFinite(entry.updated) ? entry.updated : Date.now();
          if (projectTypes.get(entry.projectId) === "journal") {
            const total = journalWordCount(entry.body);
            const previous = journalTotals.get(entry.projectId) ?? 0;
            journalTotals.set(entry.projectId, total);
            push({
              projectId: entry.projectId,
              kind: "journal",
              action: "updated",
              entityId: journalChapterId(entry.projectId),
              title: "Journal entry",
              words: Math.max(0, total - previous),
              ts,
              backfilled: true,
            });
          } else {
            push({
              projectId: entry.projectId,
              kind: "diary",
              action: "updated",
              entityId: entry.id,
              title: "Diary entry",
              words: chapterWordCount(entry.body),
              ts,
              backfilled: true,
            });
          }
        }

        for (const note of await tx.table<Note>("notes").toArray()) {
          if (!Number.isFinite(note.updated)) continue;
          push({
            projectId: note.projectId,
            kind: "note",
            action: "updated",
            entityId: note.id,
            title: note.title || "Untitled note",
            words: 0,
            ts: note.updated,
            backfilled: true,
          });
        }

        for (const system of await tx.table<PowerSystem>("powerSystems").toArray()) {
          if (!Number.isFinite(system.updated)) continue;
          push({
            projectId: system.projectId,
            kind: "power",
            action: "updated",
            entityId: system.id,
            title: system.systemName || "Power system",
            words: 0,
            ts: system.updated,
            backfilled: true,
          });
        }

        if (rows.length) {
          await tx.table<ActivityEvent>("activity").bulkAdd(rows);
        }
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

export interface ActivityInput {
  projectId: string;
  kind: ActivityKind;
  action?: ActivityAction;
  entityId: string;
  title: string;
  /** Net words added; negative when words were cut. */
  words?: number;
  ts?: number;
  backfilled?: boolean;
}

/**
 * Records one timestamped write. Repeated saves of the same record inside the
 * merge window collapse into the most recent entry so the calendar shows a
 * session rather than every autosave.
 */
export async function logActivity(input: ActivityInput): Promise<void> {
  const ts = input.ts ?? Date.now();
  const words = input.words ?? 0;
  const action = input.action ?? "updated";
  const title = input.title.trim() || "Untitled";
  const date = localDateKey(new Date(ts));

  if (action === "updated") {
    const recent = await db.activity
      .where("[entityId+ts]")
      .between(
        [input.entityId, ts - ACTIVITY_MERGE_WINDOW_MS],
        [input.entityId, ts],
        true,
        true,
      )
      .last();
    if (recent && recent.action === "updated" && recent.date === date) {
      await db.activity.update(recent.id, {
        projectId: input.projectId,
        title,
        words: recent.words + words,
        ts,
        date,
        backfilled: false,
      });
      return;
    }
  }

  await db.activity.add({
    id: makeId(),
    projectId: input.projectId,
    kind: input.kind,
    action,
    entityId: input.entityId,
    title,
    words,
    date,
    ts,
    ...(input.backfilled ? { backfilled: true } : {}),
  });
}

export function clampWordGoal(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_WORD_GOAL;
  return Math.min(MAX_WORD_GOAL, Math.max(MIN_WORD_GOAL, Math.round(value)));
}

export async function getWordGoal(): Promise<number> {
  const row = await db.settings.get(WORD_GOAL_KEY);
  return typeof row?.value === "number" ? clampWordGoal(row.value) : DEFAULT_WORD_GOAL;
}

export async function setWordGoal(value: number): Promise<number> {
  const goal = clampWordGoal(value);
  await db.settings.put({ id: WORD_GOAL_KEY, value: goal });
  return goal;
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
      db.activity,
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
        db.activity.where("projectId").equals(projectId).delete(),
      ]);
      await db.projects.delete(projectId);
    },
  );
}

export async function createChapter(projectId: string, title = "Untitled chapter"): Promise<Chapter> {
  return db.transaction("rw", [db.chapters, db.activity], async () => {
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
    await logActivity({
      projectId,
      kind: "chapter",
      action: "created",
      entityId: chapter.id,
      title: chapter.title || "Untitled chapter",
      words: 0,
      ts: timestamp,
    });
    return chapter;
  });
}

export async function saveChapter(
  chapterId: string,
  patch: Partial<
    Pick<Chapter, "title" | "body" | "status" | "mentionedChars" | "snapshots">
  >,
): Promise<void> {
  const timestamp = Date.now();
  await db.transaction("rw", [db.chapters, db.activity], async () => {
    const previous = await db.chapters.get(chapterId);
    await db.chapters.update(chapterId, {
      ...patch,
      updated: timestamp,
    });
    if (!previous) return;

    const previousWords = chapterWordCount(previous.body);
    const nextWords =
      patch.body === undefined ? previousWords : chapterWordCount(patch.body);
    const words = nextWords - previousWords;
    const titleChanged = patch.title !== undefined && patch.title !== previous.title;
    if (words === 0 && !titleChanged) return;

    await logActivity({
      projectId: previous.projectId,
      kind: "chapter",
      entityId: previous.id,
      title: patch.title ?? previous.title ?? "Untitled chapter",
      words,
      ts: timestamp,
    });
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
  const timestamp = Date.now();
  await db.transaction("rw", [db.journalEntries, db.activity], async () => {
    const previous = await db.journalEntries.get(entryId);
    await db.journalEntries.update(entryId, { body, updated: timestamp });
    if (!previous) return;
    const words = chapterWordCount(body) - chapterWordCount(previous.body);
    if (words === 0) return;
    await logActivity({
      projectId: previous.projectId,
      kind: "diary",
      entityId: entryId,
      title: "Diary entry",
      words,
      ts: timestamp,
    });
  });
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
  const entryId = `journal-entry:${projectId}:${date}`;
  await db.transaction("rw", [db.chapters, db.journalEntries, db.activity], async () => {
    const previous = await db.journalEntries.get(entryId);
    await db.chapters.update(chapterId, { body, updated: timestamp });
    await db.journalEntries.put({
      id: entryId,
      projectId,
      date,
      body,
      updated: timestamp,
    });
    if (!previous) return;
    const words = journalWordCount(body) - journalWordCount(previous.body);
    if (words === 0) return;
    await logActivity({
      projectId,
      kind: "journal",
      entityId: chapterId,
      title: "Journal entry",
      words,
      ts: timestamp,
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
