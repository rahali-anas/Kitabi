const WEEKDAY_LONG = new Intl.DateTimeFormat("en-GB", { weekday: "long" });
const WEEKDAY_SHORT = new Intl.DateTimeFormat("en-GB", { weekday: "short" });
const DAY_NUMBER = new Intl.DateTimeFormat("en-GB", { day: "numeric" });
const MONTH_LONG = new Intl.DateTimeFormat("en-GB", { month: "long" });
const MONTH_YEAR = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
});

/** Parses a local `YYYY-MM-DD` key without drifting through UTC. */
export function dateFromKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

export interface DiaryDateParts {
  weekday: string;
  shortWeekday: string;
  day: string;
  month: string;
  year: string;
  monthYear: string;
}

export function diaryDateParts(dateKey: string): DiaryDateParts {
  const date = dateFromKey(dateKey);
  return {
    weekday: WEEKDAY_LONG.format(date),
    shortWeekday: WEEKDAY_SHORT.format(date),
    day: DAY_NUMBER.format(date),
    month: MONTH_LONG.format(date),
    year: String(date.getFullYear()),
    monthYear: MONTH_YEAR.format(date),
  };
}

export function monthHeading(dateKey: string): string {
  return MONTH_YEAR.format(dateFromKey(`${dateKey.slice(0, 7)}-01`));
}

export function yesterdayKey(today = new Date()): string {
  const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  return `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, "0")}-${`${date.getDate()}`.padStart(2, "0")}`;
}

export function relativeDayLabel(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) return "Today";
  if (dateKey === yesterdayKey(dateFromKey(todayKey))) {
    const date = dateFromKey(dateKey);
    return `Yesterday · ${WEEKDAY_LONG.format(date)}`;
  }
  return WEEKDAY_LONG.format(dateFromKey(dateKey));
}
