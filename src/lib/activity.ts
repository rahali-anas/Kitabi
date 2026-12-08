import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import { DEFAULT_WORD_GOAL, WORD_GOAL_KEY, db, localDateKey } from "../db";
import type { ActivityEvent } from "../types";
import { dateFromKey } from "./dates";

export interface DayActivity {
  date: string;
  events: ActivityEvent[];
  /** Net words for the day: additions minus cuts. */
  words: number;
  /** Gross words added, ignoring anything cut in the same day. */
  written: number;
  changes: number;
}

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export function groupActivityByDate(
  events: ActivityEvent[],
): Map<string, DayActivity> {
  const days = new Map<string, DayActivity>();
  for (const event of events) {
    let day = days.get(event.date);
    if (!day) {
      day = { date: event.date, events: [], words: 0, written: 0, changes: 0 };
      days.set(event.date, day);
    }
    day.events.push(event);
    day.words += event.words;
    if (event.words > 0) day.written += event.words;
    day.changes += 1;
  }
  for (const day of days.values()) {
    day.events.sort((a, b) => a.ts - b.ts);
  }
  return days;
}

/**
 * Turns a day's word count into one of four ink densities. The daily goal is
 * the yardstick, so a day at the mark is the darkest shade.
 */
export function heatLevel(day: DayActivity | undefined, goal: number): HeatLevel {
  if (!day || day.changes === 0) return 0;
  const words = Math.max(0, day.words);
  if (words === 0) return 1;
  const ratio = words / Math.max(1, goal);
  if (ratio >= 1) return 4;
  if (ratio >= 0.5) return 3;
  if (ratio >= 0.2) return 2;
  return 1;
}

export function goalMetOn(day: DayActivity | undefined, goal: number): boolean {
  return Boolean(day) && (day?.words ?? 0) >= goal;
}

export function shiftDateKey(dateKey: string, days: number): string {
  const date = dateFromKey(dateKey);
  return localDateKey(
    new Date(date.getFullYear(), date.getMonth(), date.getDate() + days),
  );
}

export interface GoalSummary {
  goal: number;
  todayWords: number;
  todayChanges: number;
  goalMetToday: boolean;
  /** Consecutive days at the mark, counting today or (before writing) yesterday. */
  streak: number;
  longestStreak: number;
  daysMet: number;
  activeDays: number;
}

export function summarizeGoal(
  days: Map<string, DayActivity> | undefined,
  goal: number,
  today = localDateKey(),
): GoalSummary {
  if (!days) {
    return {
      goal,
      todayWords: 0,
      todayChanges: 0,
      goalMetToday: false,
      streak: 0,
      longestStreak: 0,
      daysMet: 0,
      activeDays: 0,
    };
  }

  const todayDay = days.get(today);
  const todayWords = Math.max(0, todayDay?.words ?? 0);
  const met = (key: string) => goalMetOn(days.get(key), goal);

  const todayMet = met(today);
  let streak = 0;
  let cursor = todayMet ? today : shiftDateKey(today, -1);
  while (met(cursor) && streak < 5000) {
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  const keys = Array.from(days.keys()).sort();
  let longest = 0;
  let run = 0;
  let previous: string | null = null;
  let daysMet = 0;
  for (const key of keys) {
    if (!met(key)) {
      run = 0;
      previous = key;
      continue;
    }
    daysMet += 1;
    run = previous && shiftDateKey(previous, 1) === key ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = key;
  }

  return {
    goal,
    todayWords,
    todayChanges: todayDay?.changes ?? 0,
    goalMetToday: todayMet,
    streak,
    longestStreak: longest,
    daysMet,
    activeDays: days.size,
  };
}

export function monthTitle(cursor: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
  }).format(cursor);
}

export function monthShort(dateKey: string): string {
  return new Intl.DateTimeFormat("en-GB", { month: "short" }).format(
    dateFromKey(dateKey),
  );
}

export function dayNumberLabel(dateKey: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric" }).format(
    dateFromKey(dateKey),
  );
}

export function fullDayLabel(dateKey: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(dateFromKey(dateKey));
}

export function timeLabel(ts: number): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

export function shiftMonth(cursor: Date, delta: number): Date {
  return new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1);
}

export function startOfMonth(date = new Date()): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export interface CalendarCell {
  key: string;
  day: number;
  inMonth: boolean;
}

/**
 * A six-week, Monday-first month grid. Neighbouring days are included so the
 * block keeps a steady height and month edges stay legible.
 */
export function buildMonthGrid(cursor: Date): CalendarCell[] {
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const cells: CalendarCell[] = [];
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(year, month, 1 - offset + index);
    cells.push({
      key: localDateKey(date),
      day: date.getDate(),
      inMonth: date.getMonth() === month,
    });
  }
  return cells;
}

export function calendarRange(cells: CalendarCell[]): {
  startKey: string;
  endKey: string;
} {
  const first = cells[0];
  const last = cells[cells.length - 1];
  return {
    startKey: first ? first.key : localDateKey(),
    endKey: last ? last.key : localDateKey(),
  };
}

export function useWordGoal(): number {
  const row = useLiveQuery(() => db.settings.get(WORD_GOAL_KEY), []);
  return typeof row?.value === "number" ? row.value : DEFAULT_WORD_GOAL;
}

export function useActivityDays(
  projectId: string | null,
  startKey: string,
  endKey: string,
): Map<string, DayActivity> | undefined {
  return useLiveQuery(async () => {
    const events = projectId
      ? await db.activity
          .where("[projectId+date]")
          .between([projectId, startKey], [projectId, endKey], true, true)
          .toArray()
      : await db.activity
          .where("date")
          .between(startKey, endKey, true, true)
          .toArray();
    return groupActivityByDate(events);
  }, [projectId, startKey, endKey]);
}

export interface TodayActivity {
  date: string;
  words: number;
  changes: number;
  day: DayActivity | undefined;
}

export function useTodayActivity(projectId: string | null = null): TodayActivity {
  const today = localDateKey();
  const days = useActivityDays(projectId, today, today);
  const day = days?.get(today);
  return {
    date: today,
    words: Math.max(0, day?.words ?? 0),
    changes: day?.changes ?? 0,
    day,
  };
}

export function useRecentActivity(
  projectId: string | null = null,
  lookbackDays = 220,
): Map<string, DayActivity> | undefined {
  const today = localDateKey();
  const startKey = shiftDateKey(today, -lookbackDays);
  return useActivityDays(projectId, startKey, today);
}

export function useGoalSummary(projectId: string | null = null): GoalSummary {
  const goal = useWordGoal();
  const today = localDateKey();
  const days = useRecentActivity(projectId);
  return useMemo(() => summarizeGoal(days, goal, today), [days, goal, today]);
}

export function useProjectNames(): Map<string, string> | undefined {
  const projects = useLiveQuery(() => db.projects.toArray(), []);
  return useMemo(() => {
    if (!projects) return undefined;
    return new Map(projects.map((project) => [project.id, project.name]));
  }, [projects]);
}
