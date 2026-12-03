import { useLiveQuery } from "dexie-react-hooks";
import { createContext, useContext, type ReactNode } from "react";
import { db } from "../../db";
import type {
  Chapter,
  Character,
  Note,
  PowerSystem,
  Project,
  Storyline,
} from "../../types";

export interface StoryData {
  project: Project;
  chapters: Chapter[];
  characters: Character[];
  storylines: Storyline[];
  notes: Note[];
  powerSystem: PowerSystem | undefined;
}

interface StoryDataValue {
  data: StoryData | undefined;
  loading: boolean;
  missing: boolean;
}

const StoryDataContext = createContext<StoryDataValue>({
  data: undefined,
  loading: true,
  missing: false,
});

export function StoryDataProvider({
  projectId,
  children,
}: {
  projectId: string;
  children: ReactNode;
}) {
  const result = useLiveQuery(async () => {
    const project = await db.projects.get(projectId);
    if (!project) return null;
    const [chapters, characters, storylines, notes, powerSystem] = await Promise.all([
      db.chapters.where("projectId").equals(projectId).toArray(),
      db.characters.where("projectId").equals(projectId).toArray(),
      db.storylines.where("projectId").equals(projectId).toArray(),
      db.notes.where("projectId").equals(projectId).toArray(),
      db.powerSystems.where("projectId").equals(projectId).first(),
    ]);
    chapters.sort((a, b) => a.order - b.order);
    return { project, chapters, characters, storylines, notes, powerSystem };
  }, [projectId]);

  const value: StoryDataValue =
    result === undefined
      ? { data: undefined, loading: true, missing: false }
      : result === null
        ? { data: undefined, loading: false, missing: true }
        : { data: result, loading: false, missing: false };

  return (
    <StoryDataContext.Provider value={value}>{children}</StoryDataContext.Provider>
  );
}

export function useStoryData(): StoryDataValue {
  return useContext(StoryDataContext);
}
