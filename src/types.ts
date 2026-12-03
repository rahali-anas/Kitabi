export type ProjectType = "story" | "diary" | "journal";

export type ChapterStatus = "draft" | "revising" | "done";

export interface Project {
  id: string;
  name: string;
  type: ProjectType;
  hasPowerSystem: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ChapterSnapshot {
  ts: number;
  title: string;
  body: string;
}

export interface Chapter {
  id: string;
  projectId: string;
  title: string;
  /** BlockNote JSON. */
  body: string;
  order: number;
  status: ChapterStatus;
  mentionedChars: string[];
  snapshots: ChapterSnapshot[];
  created: number;
  updated: number;
}

export interface CharacterRelation {
  type: string;
  targetId: string;
}

export interface Character {
  id: string;
  projectId: string;
  name: string;
  title: string;
  age: string;
  sex: string;
  race: string;
  powers: string[];
  relations: CharacterRelation[];
  lore: string;
  /** Data URL. */
  portrait: string;
}

export interface Storyline {
  id: string;
  projectId: string;
  title: string;
  year: number;
  description: string;
  mentionedChars: string[];
}

export interface Note {
  id: string;
  projectId: string;
  title: string;
  body: string;
  tags: string[];
  pinned: boolean;
  created: number;
  updated: number;
}

export interface MediaAsset {
  id: string;
  projectId: string;
  name: string;
  type: "image" | "audio" | "video";
  blob: Blob;
  tags: string[];
  created: number;
}

export interface PowerEntry {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  /** Comma-separated sub-entries, as stored in the data model. */
  subEntries: string;
}

export interface PowerCategory {
  id: string;
  name: string;
  description: string;
  color: string;
  entries: PowerEntry[];
}

export interface PowerSystem {
  id: string;
  projectId: string;
  systemName: string;
  systemDesc: string;
  categories: PowerCategory[];
  notes: string[];
  updated: number;
}

export interface JournalEntry {
  id: string;
  projectId: string;
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string;
  /** BlockNote JSON snapshot of the journal at the last save that day. */
  body: string;
  updated: number;
}

export type EntityKind = "character" | "note" | "storyline";

export interface ResolvedEntity {
  id: string;
  kind: EntityKind;
  name: string;
}

export type ResolverMap = Map<string, ResolvedEntity>;

export type StorySection =
  | "dashboard"
  | "index"
  | "manuscript"
  | "characters"
  | "storylines"
  | "notes"
  | "power";

export const CHAPTER_STATUS_LABELS: Record<ChapterStatus, string> = {
  draft: "Draft",
  revising: "Revising",
  done: "Done",
};

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  story: "Story",
  diary: "Diary",
  journal: "Journal",
};
