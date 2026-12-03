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
