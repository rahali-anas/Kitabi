import { Check, Flame, Pencil, Target } from "lucide-react";
import { useState } from "react";
import {
  MAX_WORD_GOAL,
  MIN_WORD_GOAL,
  setWordGoal,
} from "../../db";
import { useGoalSummary } from "../../lib/activity";
import { cn } from "../../lib/cn";
import { Button } from "../ui/button";
import { Input } from "../ui/field";
import { notify } from "../ui/toast";

interface GoalCardProps {
  compact?: boolean;
  className?: string;
}

function wordsValue(value: number): string {
  return Math.round(value).toLocaleString("en-GB");
}

export function GoalCard({ compact = false, className }: GoalCardProps) {
  const summary = useGoalSummary();
  const goal = summary.goal;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(goal));
  const [saving, setSaving] = useState(false);

  const words = summary.todayWords;
  const percent = goal > 0 ? Math.min(100, Math.round((words / goal) * 100)) : 0;
  const remaining = Math.max(0, goal - words);
  const over = Math.max(0, words - goal);

  const beginEdit = () => {
    setDraft(String(goal));
    setEditing(true);
  };

  const saveGoal = async () => {
    const parsed = Number.parseInt(draft, 10);
    if (!Number.isFinite(parsed)) {
      notify("That is not a number", "Enter a daily goal in words.", "error");
      return;
    }
    setSaving(true);
    try {
      const next = await setWordGoal(parsed);
      setEditing(false);
      notify(
        "Daily goal set",
        `${wordsValue(next)} words a day. Today already counts ${wordsValue(words)}.`,
        "success",
      );
    } catch {
      notify("Could not save the goal", "Nothing was changed. Please try again.", "error");
    } finally {
      setSaving(false);
    }
  };

  const copy =
    words === 0
      ? `A blank page. ${wordsValue(goal)} words to the mark.`
      : remaining > 0
        ? `${wordsValue(remaining)} words to the mark.`
        : `${wordsValue(over)} words past the mark.`;

  return (
    <section
      className={cn(
        "goal-card",
        compact && "is-compact",
        summary.goalMetToday && "is-met",
        className,
      )}
      aria-label="Daily word goal"
    >
      <header className="goal-head">
        <p className="section-kicker">
          <Target size={14} strokeWidth={1.7} aria-hidden="true" />
          Daily goal
        </p>
        {editing ? null : (
          <button
            type="button"
            className="text-button goal-edit-link"
            onClick={beginEdit}
            aria-label="Change the daily word goal"
          >
            <Pencil size={12} strokeWidth={1.7} aria-hidden="true" />
            Edit
          </button>
        )}
      </header>

      {editing ? (
        <form
          className="goal-form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveGoal();
          }}
        >
          <label className="goal-form-label" htmlFor="word-goal-input">
            Words a day
          </label>
          <div className="goal-form-row">
            <Input
              id="word-goal-input"
              type="number"
              inputMode="numeric"
              min={MIN_WORD_GOAL}
              max={MAX_WORD_GOAL}
              step={50}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              autoFocus
            />
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={saving}
              leading={<Check size={14} strokeWidth={1.9} />}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
            <Button
              variant="quiet"
              size="sm"
              onClick={() => setEditing(false)}
              disabled={saving}
            >
              Cancel
            </Button>
          </div>
          <p className="goal-form-hint">
            Between {MIN_WORD_GOAL} and {wordsValue(MAX_WORD_GOAL)} words.
          </p>
        </form>
      ) : (
        <>
          <div className="goal-figure">
            <span className="goal-value">{wordsValue(words)}</span>
            <span className="goal-target">
              / {wordsValue(goal)} words today
            </span>
            <span className="goal-percent">{percent}%</span>
          </div>
          <div
            className="goal-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={goal}
            aria-valuenow={Math.min(words, goal)}
            aria-label="Words written today against the daily goal"
          >
            <span className="goal-fill" style={{ width: `${percent}%` }} />
          </div>
          <p className="goal-copy">{copy}</p>
          <footer className="goal-foot">
            <span className={cn("goal-streak", summary.streak > 0 && "is-live")}>
              <Flame size={13} strokeWidth={1.7} aria-hidden="true" />
              {summary.streak > 0
                ? `${summary.streak}-day streak`
                : "No streak yet"}
            </span>
            <span>
              {summary.daysMet} {summary.daysMet === 1 ? "day" : "days"} at the mark
            </span>
          </footer>
        </>
      )}
    </section>
  );
}

/** A small "today" meter for the footers of the writing surfaces. */
export function TodayProgress() {
  const summary = useGoalSummary();
  const percent =
    summary.goal > 0
      ? Math.min(100, Math.round((summary.todayWords / summary.goal) * 100))
      : 0;
  return (
    <span
      className={cn("today-progress", summary.goalMetToday && "is-met")}
      title={`${wordsValue(summary.todayWords)} of ${wordsValue(summary.goal)} words written today`}
    >
      <span className="today-progress-track" aria-hidden="true">
        <span
          className="today-progress-fill"
          style={{ width: `${percent}%` }}
        />
      </span>
      <span className="today-progress-copy">
        Today {wordsValue(summary.todayWords)}/{wordsValue(summary.goal)}
      </span>
    </span>
  );
}
