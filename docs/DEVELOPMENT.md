# Development

To get the app running first, see the [README](../README.md#run-it-locally).

## Frontend development

For hot reload, run the Flask server as above and, in a second terminal:

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173, /api and live updates proxied to Flask
```

## The preview's sample data

`/preview` uses JSON files in `frontend/src/preview/data`, exported from the demo seed and never from
a real database. After changing `cavvie/demo.py`, the library, or how streaks and dashboards are
calculated, export them again from `backend/` and run the frontend tests, which compare the
preview's numbers with Flask's:

```bash
.venv/Scripts/python tools/export_preview.py
```

The preview has its own copy of the API in `frontend/src/preview/server.ts`. A new API route needs a
matching one there.

## Tests

```bash
cd backend
.venv/Scripts/python -m pytest      # Windows   (.venv/bin/python on macOS/Linux)

cd frontend
npm test                            # Vitest unit tests for src/lib
```

Set `TEST_DATABASE_URL` to a PostgreSQL URL to run the same suite against Postgres
(`docker compose up -d` in `backend/` starts one on port 5433).

End-to-end browser test against a running server (uses Microsoft Edge through Playwright):

```bash
cd frontend
node scripts/e2e.mjs http://127.0.0.1:5000 sam "<demo password>"
```

It signs in, posts, edits, comments, chats, plans, sets a goal, creates an invite and
signs up a new member with it, so run it against demo data, not a real group.

Two more take a server address and an engine (`chromium`, `firefox` or `webkit`; install the last two
with `npx playwright install firefox webkit`):

- `node scripts/preview.mjs` checks the preview, and fails if it ever calls the API. Safe on any server.
- `node scripts/motion.mjs` records the frames of each animation and measures frame pacing, optionally with a
  slower CPU (`… <url> <password> 4 390`) or `--no-gpu`. It posts nothing.
- `node scripts/interactions.mjs` checks chat replies and reactions, feed comments, moving between screens,
  tooltips, group milestones, dragging, typing notices, mention cards and uploads with two
  members signed in. It writes data.

## The exercise and stretch library

Hand-picked everyday exercises, activities and stretches live in
`backend/cavvie/library_seed.py`. The long tail comes from
[free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain, the
Unlicense), converted into `backend/cavvie/data/exercises.json` and `stretches.json` by:

```bash
cd backend
curl -fsSL -o exercises.json https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json
python tools/import_free_exercise_db.py exercises.json
```

`flask seed-library` (run on every start) adds new items and updates the library's own,
and never touches exercises or stretches that members added.
