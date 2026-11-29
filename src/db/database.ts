import Dexie, { type Table } from 'dexie';

export interface Project {
  id: string;
  name: string;
  type: 'story' | 'diary' | 'journal';
  hasPowerSystem: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Chapter {
  id: string;
  projectId: string;
  title: string;
  body: string;
  order: number;
  status: 'draft' | 'revising' | 'done';
  mentionedChars: string[];
  snapshots: { ts: number; title: string; body: string }[];
  created: number;
  updated: number;
  journalDate?: string;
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
  relations: { type: string; targetId: string }[];
  lore: string;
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
  type: 'image' | 'audio' | 'video';
  blob: Blob;
  tags: string[];
  created: number;
}

export interface PowerEntry {
  id: string;
  name: string;
  subtitle: string;
  description: string;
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
  date: string; // YYYY-MM-DD
  body: string; // BlockNote JSON
  updated: number;
}

export class StoryDatabase extends Dexie {
  projects!: Table<Project, string>;
  chapters!: Table<Chapter, string>;
  characters!: Table<Character, string>;
  storylines!: Table<Storyline, string>;
  notes!: Table<Note, string>;
  media!: Table<MediaAsset, string>;
  powerSystems!: Table<PowerSystem, string>;
  journalEntries!: Table<JournalEntry, string>;

  constructor() {
    // ONLY CALL THIS ONCE
    super('StoryWorkstation');
    
    this.version(1).stores({
      projects: 'id, name, updatedAt',
      chapters: 'id, projectId, order, updatedAt',
      characters: 'id, projectId, name',
      storylines: 'id, projectId, year',
      notes: 'id, projectId, updatedAt',
      media: 'id, projectId, type',
    });
    
    this.version(2).stores({
      projects: 'id, name, updatedAt',
      chapters: 'id, projectId, order, updatedAt',
      characters: 'id, projectId, name',
      storylines: 'id, projectId, year',
      notes: 'id, projectId, updatedAt',
      media: 'id, projectId, type',
      powerSystems: 'id, projectId',
    });
    
    // v3 adds the `type` index (and the required `type` field) to projects.
    // It must NOT wipe user data: backfill `type` for legacy rows instead.
    this.version(3)
      .stores({
        projects: 'id, name, updatedAt, type',
        chapters: 'id, projectId, order, updatedAt',
        characters: 'id, projectId, name',
        storylines: 'id, projectId, year',
        notes: 'id, projectId, updatedAt',
        media: 'id, projectId, type',
        powerSystems: 'id, projectId',
      })
      .upgrade(async (tx) => {
        await tx
          .table('projects')
          .toCollection()
          .modify((p: Project) => {
            if (!p.type) p.type = 'story';
          });
      });

    this.version(4).stores({
      projects: 'id, name, updatedAt, type',
      chapters: 'id, projectId, order, updatedAt',
      characters: 'id, projectId, name',
      storylines: 'id, projectId, year',
      notes: 'id, projectId, updatedAt',
      media: 'id, projectId, type',
      powerSystems: 'id, projectId',
      journalEntries: 'id, projectId, date',
    });
  }
}

export const db = new StoryDatabase();