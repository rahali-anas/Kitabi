import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useMemo, useState } from "react";
import { localDateKey } from "../../db";
import {
  buildMonthGrid,
  calendarRange,
  fullDayLabel,
  goalMetOn,
  heatLevel,
  monthTitle,
  shiftMonth,
  startOfMonth,
  timeLabel,
  useActivityDays,
  useProjectNames,
  useWordGoal,
} from "../../lib/activity";
import { cn } from "../../lib/cn";
import { dateFromKey } from "../../lib/dates";
import type { ActivityEvent } from "../../types";
import { ACTIVITY_KIND_LABELS } from "../../types";
import { Button, IconButton } from "../ui/button";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface ActivityCalendarProps {
  /** `null` shows every volume in the browser. */
  projectId: string | null;
  initialDate?: string;
  onOpenEvent?: (event: ActivityEvent) => void;
  className?: string;
}

function compactWords(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10_000 ? 0 : 1)}k`;
  return String(value);
}

function signedWords(value: number): string {
  if (value > 0) return `+${value.toLocaleString("en-GB")}`;
  if (value < 0) return `−${Math.abs(value).toLocaleString("en-GB")}`;
  return "0";
}

export function ActivityCalendar({
  projectId,
  initialDate,
  onOpenEvent,
  className,
}: ActivityCalendarProps) {
  const today = localDateKey();
  const [cursor, setCursor] = useState(() =>
    startOfMonth(initialDate ? dateFromKey(initialDate) : new Date()),
  );
  const [selected, setSelected] = useState(() => initialDate ?? today);

  const cells = useMemo(() => buildMonthGrid(cursor), [cursor]);
  const range = useMemo(() => calendarRange(cells), [cells]);
  const days = useActivityDays(projectId, range.startKey, range.endKey);
  const goal = useWordGoal();
  const projectNames = useProjectNames();
  const showProject = projectId === null;

  const monthStats = useMemo(() => {
    let words = 0;
    let activeDays = 0;
    let met = 0;
    for (const cell of cells) {
      if (!cell.inMonth) continue;
      const day = days?.get(cell.key);
      if (!day) continue;
      activeDays += 1;
      words += Math.max(0, day.words);
      if (goalMetOn(day, goal)) met += 1;
    }
    return { words, activeDays, met };
  }, [cells, days, goal]);

  const select = (key: string) => {
    setSelected(key);
    const [year, month] = key.split("-").map(Number);
    if (
      cursor.getFullYear() !== year ||
      cursor.getMonth() !== (month ?? 1) - 1
    ) {
      setCursor(new Date(year ?? 1970, (month ?? 1) - 1, 1));
    }
  };

  const goToday = () => {
    setSelected(today);
    setCursor(startOfMonth(new Date()));
  };

  const selectedDay = days?.get(selected);
  const selectedLevel = heatLevel(selectedDay, goal);
  const selectedMet = goalMetOn(selectedDay, goal);

  return (
    <div className={cn("writing-calendar", className)}>
      <div className="calendar-panel">
        <header className="calendar-head">
          <div className="calendar-heading">
            <h3 className="calendar-month">{monthTitle(cursor)}</h3>
            <p className="calendar-month-meta">
              {days === undefined
                ? "Reading the calendar…"
                : monthStats.activeDays === 0
                  ? "No ink this month yet."
                  : monthStats.words > 0
                    ? `${monthStats.words.toLocaleString("en-GB")} words on ${
                        monthStats.activeDays
                      } ${
                        monthStats.activeDays === 1 ? "day" : "days"
                      } · ${monthStats.met} at the mark`
                    : `${monthStats.activeDays} ${
                        monthStats.activeDays === 1 ? "day" : "days"
                      } with changes · ${monthStats.met} at the mark`}
            </p>
          </div>
          <div className="calendar-nav">
            <IconButton
              label="Previous month"
              onClick={() => setCursor(shiftMonth(cursor, -1))}
            >
              <ChevronLeft size={17} strokeWidth={1.7} />
            </IconButton>
            <Button variant="quiet" size="sm" onClick={goToday}>
              Today
            </Button>
            <IconButton
              label="Next month"
              onClick={() => setCursor(shiftMonth(cursor, 1))}
            >
              <ChevronRight size={17} strokeWidth={1.7} />
            </IconButton>
          </div>
        </header>

        <div className="calendar-weekdays" aria-hidden="true">
          {WEEKDAYS.map((weekday) => (
            <span key={weekday} className="calendar-weekday">
              {weekday}
            </span>
          ))}
        </div>

        <div
          className="calendar-grid"
          role="group"
          aria-label={`Writing activity for ${monthTitle(cursor)}`}
        >
          {cells.map((cell) => {
            const day = days?.get(cell.key);
            const level = heatLevel(day, goal);
            const words = Math.max(0, day?.words ?? 0);
            const met = goalMetOn(day, goal);
            const isToday = cell.key === today;
            const isSelected = cell.key === selected;
            const summary = day
              ? `${words.toLocaleString("en-GB")} words, ${day.changes} ${
                  day.changes === 1 ? "change" : "changes"
                }`
              : "nothing recorded";
            return (
              <button
                type="button"
                key={cell.key}
                className={cn(
                  "calendar-day",
                  `heat-level-${level}`,
                  !cell.inMonth && "is-outside",
                  isToday && "is-today",
                  isSelected && "is-selected",
                  met && "is-met",
                )}
                onClick={() => select(cell.key)}
                aria-pressed={isSelected}
                aria-label={`${fullDayLabel(cell.key)}: ${summary}`}
                title={`${fullDayLabel(cell.key)} — ${summary}`}
              >
                <span className="calendar-day-number">{cell.day}</span>
                {day ? (
                  <span className="calendar-day-words">
                    {words > 0 ? compactWords(words) : "·"}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="heatmap-legend calendar-legend" aria-hidden="true">
          <span>Fewer words</span>
          <span className="heat-swatch heat-level-1" />
          <span className="heat-swatch heat-level-2" />
          <span className="heat-swatch heat-level-3" />
          <span className="heat-swatch heat-level-4" />
          <span>At the goal</span>
        </div>
      </div>

      <section
        className={cn(
          "day-detail",
          selectedLevel === 0 && "is-empty",
          selectedMet && "is-met",
        )}
        aria-label={`Activity on ${fullDayLabel(selected)}`}
      >
        <header className="day-detail-head">
          <p className="section-kicker">
            <CalendarDays size={14} strokeWidth={1.7} aria-hidden="true" />
            {selected === today ? "Today" : "Selected day"}
          </p>
          <h3 className="day-detail-title">{fullDayLabel(selected)}</h3>
          <p className="day-detail-meta">
            {days === undefined ? (
              "Reading the day…"
            ) : selectedDay ? (
              <>
                <strong>{signedWords(selectedDay.words)}</strong> net words
                <span className="footer-sep" aria-hidden="true">
                  ·
                </span>
                {selectedDay.changes}{" "}
                {selectedDay.changes === 1 ? "change" : "changes"}
                {selectedMet ? (
                  <span className="day-goal-badge">
                    <Check size={11} strokeWidth={2.2} aria-hidden="true" />
                    Goal met
                  </span>
                ) : null}
              </>
            ) : (
              "No page was touched on this day."
            )}
          </p>
        </header>

        {days === undefined ? (
          <p className="loading-copy day-detail-loading" role="status">
            Reading the day…
          </p>
        ) : selectedDay ? (
          <ol className="activity-list">
            {selectedDay.events.map((event) => {
              const volume =
                showProject && projectNames
                  ? projectNames.get(event.projectId)
                  : undefined;
              const row = (
                <>
                  <span className="activity-time">{timeLabel(event.ts)}</span>
                  <span className="activity-kind">
                    {ACTIVITY_KIND_LABELS[event.kind]}
                  </span>
                  <span className="activity-main">
                    <span className="activity-title">{event.title}</span>
                    <span className="activity-sub">
                      {event.action === "created" ? "Created" : "Revised"}
                      {volume ? ` · ${volume}` : ""}
                      {event.backfilled ? " · imported earlier work" : ""}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "activity-words",
                      event.words > 0 && "is-added",
                      event.words < 0 && "is-cut",
                    )}
                  >
                    {event.words === 0
                      ? "—"
                      : signedWords(event.words)}
                  </span>
                </>
              );
              return (
                <li key={event.id}>
                  {onOpenEvent ? (
                    <button
                      type="button"
                      className="activity-row is-openable"
                      onClick={() => onOpenEvent(event)}
                      aria-label={`Open ${event.title} from ${timeLabel(event.ts)}`}
                    >
                      {row}
                    </button>
                  ) : (
                    <div className="activity-row">{row}</div>
                  )}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="activity-empty">
            Nothing was added or changed on this day. A blank day is not a lost one —
            the next page is still waiting.
          </p>
        )}
      </section>
    </div>
  );
}
