# Kitabi

A private, offline-first writing station for long-form fiction and personal writing.
Everything lives in the browser: no backend, no account, no network calls at runtime.

## Run

```bash
npm install
npm run dev
```

Open the local URL printed by Vite.

## Build

```bash
npm run typecheck
npm run build
npm run preview
```

The production output in `dist/` is a static site. It also ships a service worker, so
after the first successful load the app can be reopened without a network connection.

## The three books

- **Qisati** (`story`) — manuscript, characters, storylines, notes, and an optional
  power system, with a dashboard and a computed index.
- **Modakirati** (`diary`) — one dated page per day. Opening the module on a new day
  creates a blank page for that date; all earlier days stay available in the side rail.
- **Difttari** (`journal`) — one continuous dated page, with a new date heading added
  when the calendar day turns over.

## Writing calendar and daily goal

Every saved change is also written to a timestamped activity log, which powers:

- **The calendar.** A section in Qisati, and a calendar button in the library,
  Modakirati, and Difttari. Each day is shaded by how much was written; choosing a
  date lists what was added or changed that day, with the time, the volume, and the
  word delta. Rows open the chapter, note, character, storyline, or diary day they
  came from.
- **The daily goal.** A word target kept in the `settings` table (500 by default,
  editable from the goal card). The calendar, the story dashboard, and the footers
  of the chapter, diary, and journal editors show today's progress, how many words
  remain, the streak of consecutive days at the mark, and a dot on every calendar
  day that reached the goal.

Autosaves of the same page inside a ten-minute window collapse into one entry, so
the calendar shows writing sessions rather than every keystroke. On the first
upgrade, existing chapters, notes, diary pages, and journal days are imported into
the log; imported entries are labelled and never claim words they cannot prove.

## Storage

IndexedDB database: `StoryWorkstation`.

Project content is local to this browser. Deleting a project removes all of its child
records (chapters, characters, storylines, notes, power systems, diary pages, journal
entries, and media assets). The database's upgrade path only backfills fields; it
never deletes content.

## Notes for development

- UI state lives in Zustand; data reads use Dexie's `useLiveQuery`.
- BlockNote uses a custom inline `wikiLink` node for `[[Name]]` links.
- Design tokens and all visual rules live in `src/styles.css`; the editor's shadcn
  primitives are mapped onto the same tokens there.
