# Visual overhaul: plan and progress

Living checkpoint for the visual overhaul (themes, motion, polish). Read this first when resuming.

## Resume here

- **Done:** all seven phases have a working, verified version. See "Not done" for the brief's items that
  were left out.
- **Next, if continuing:** the "Not done" list, then a look on a real phone.

## Environment

- API: `cd backend && PYTHONIOENCODING=utf-8 .venv/Scripts/python.exe run.py serve` (port 5000)
- Frontend: `cd frontend && npx vite --port 5173 --strictPort` (proxies `/api` and `/socket.io`)
- One route in every theme: `node scripts/themes.mjs <outDir> --route /chat --width 1280 --palette violet`
  (in Git Bash, `export MSYS_NO_PATHCONV=1` first, or `/chat` becomes a Windows path)
- Captures: `node scripts/capture.mjs <outDir> --widths 390,768,1280,1920 [--routes feed] [--theme summit] [--palette lime]`
- The project is not a git repository. A pre-overhaul copy of the source and database is in
  `C:\dev\cavvie-challenge-backups\pre-overhaul-2026-12-30\`.

## Constraints found in the code

- Production CSP is `default-src 'self'` with no inline scripts. The script that applies saved
  appearance before first paint must be an external same-origin file, not an inline `<script>`.
- Styling is CSS Modules plus custom properties in `styles/tokens.css`. There is no Tailwind, so
  React Bits, Magic UI and Aceternity effects are adapted by hand, not installed.
- The store currently owns light/dark mode (`cavvie:theme`). Keep that saved choice when migrating.
- `Sheet` uses the native `<dialog>`. Exit animations must keep its focus trap and Escape handling.
- Private values are removed by the server. Visualizations use only data already sent to the viewer.
- DESIGN.md bans gradients and glows. The overhaul brief replaces that rule for the ambient layer
  only; foreground surfaces stay solid and readable.

## Architecture decisions

1. **Theme and palette are independent.** `data-visual` selects the environment, `data-theme` stays
   light/dark, and the palette sets brand custom properties derived in OKLCH.
2. **Existing token names stay** (`--volt`, `--surface`, and so on), so every component follows the
   palette without being rewritten.
3. **One ambient layer** sits behind the app: a single canvas host with lazily loaded theme
   renderers. It owns the frame loop, pixel-ratio cap, visibility pause, quality steps and disposal.
4. **Pointer and frame data never enter React state.**
5. **Motion** is loaded through `LazyMotion` with `m` components and shared tokens.
6. **Preferences** are saved locally first, then synchronized to the account in a validated JSON
   column on `user`.

## Checklist

- [x] Read docs, architecture, tokens, shell, feed, progress, goals and settings
- [x] Back up source and database
- [x] Install `motion` in `frontend`
- [x] Baseline screenshots at 390, 768, 1280 and 1920 (`screenshots/overhaul/before`)
- [x] Phase 1: tokens, palettes, custom accent, appearance settings, persistence
- [x] Phase 2: seven scenes built; tuning continues in the passes
- [x] Community constellation view
- [x] Phase 3: motion primitives, then each screen
- [x] Phase 4: polish for every page
- [x] Phase 5: Theme Lab (development only)
- [x] Phase 6: performance and accessibility
- [x] Phase 7: six review passes
- [x] Update DESIGN.md, final screenshots, findings and limitations

## Findings log

- Baseline: legible and consistent but flat. Dead black gutters at 1920, equal weight on every
  surface, almost no motion, a hole under the Weight panel on Progress.
- `networkidle` never fires here (live-update socket), so captures wait for headings instead.
- Contrast tests caught unreadable pressed buttons with dark custom accents (3.94:1). The accent
  lightness floor is now 0.68.
- Translucent accent surfaces let the ambient layer run through text. Surfaces that hold text on the
  page ground now use the opaque `--volt-surface`.
- The database migration `c41d7e0a92b6` added `user.appearance`. 8 users and 954 posts intact.

- Motion ran Momentum's endless drift on the main thread (21.5% busy while idle). It is CSS now (0.2%).
- Theme Lab previews each held a long-poll open and starved the browser's connections. Previews skip
  the live socket.
- `scripts/appearance.mjs`, `e2e.mjs` write data. Run them against a copy of the database with
  `FLASK_RATELIMIT_ENABLED=false`, because sign-in allows 10 tries per 15 minutes.

## Review passes

1. **Identity and themes.** All seven at 1920 and 390. Contour lines ran under bare text, so the
   content column got a veil.
2. **Desktop layout.** Uneven gap between Weight and Strength closed; profile stats no longer wrap;
   the veil's visible edge on short pages was feathered away.
3. **Phone and tablet.** Group count overlapped a member; veil lightened so themes stay visible.
4. **Animation.** Captured frames of celebration, reactions, workout and sheets. Fixed a stray emoji
   in the reaction burst. Judged from stills, not video.
5. **Performance, accessibility, contrast.** Momentum fix above. Web Interface Guidelines check:
   profile and chat actions became real links, `touch-action` added. Impeccable's code detector
   found nothing (regex rules only). Escape and focus return work in sheets.
6. **Cross-theme comparison and regression.** Every suite below rerun on the final build.

## Final results

- Unit 52 passed. Backend 81 passed. Contrast: all pairs pass. E2E: no problems.
- 21 routes at 320, 390, 768, 1024 and 1440: no sideways scroll, no console errors.
- 35 theme switches: no extra listeners or canvases, every replaced WebGL context released.
- Reduced motion: 0 animation frames in one second.
- Main thread, feed at 1920 (RTX 4060, 165 Hz), idle / pointer moving: Focus 0 / 8%, Summit, Flow,
  Signal and Eclipse about 2.5 / 10-12%, Constellation 5 / 28%, Momentum 0.2 / 27%. No layout shift.
- Screenshots: `screenshots/overhaul/before` and `screenshots/overhaul/after`.

## Follow-up: preview and leftovers

- **Preview** (`/preview`): opens the app as Sam without an account. All requests are answered in the
  browser by `src/preview/server.ts` from fictional data. Changes are kept in IndexedDB. Streaks, goals and
  dashboards are tested against Flask's own answers.
- **Added:** profile cards on mentions, photo upload progress, typing notices (`POST /api/typing`,
  never stored), dragging exercises by a grip (Move up and Move down remain for the keyboard).
- **Smaller first load:** the main bundle went from 566 kB to about 399 kB (179 to 131 kB gzipped). Other
  screens load while the app is idle. A screen that can't load reloads once, then shows a message
  with a retry instead of a blank page.
- **Found by testing Firefox and WebKit:** stored photos vanished after a reload in WebKit (now kept
  as bytes), and a dropped exercise jumped back to its old place in both.
- **Correction:** Flow does follow the time of day. Its light sits higher around midday. It is subtle.
- **Results:** unit 73 passed, backend 82 passed. `e2e`, `qa`, `appearance` and `contrast` pass in Edge.
  `preview` and `interactions` pass in Edge, Firefox and WebKit.

## Follow-up: the parts of the brief that were missing

- **Chat replies and reactions.** Quoted replies that jump to the original, six emoji, notifications.
  Migration `d52e8f1b03c7`; 8 users, 954 posts and 12 messages intact. Backup:
  `backend/instance/backups/cavvie-before-chat-replies.db`.
- **Moving between screens.** A feed card grows into its page and folds back; an activity's icon
  travels into the logger's header (`motion/morph.ts`, View Transitions). Back returns to the same
  scroll position. Logger tabs and steps slide in the direction you go.
- **Comments in the feed**, opening in place with the latest three.
- **Tooltips.** One layer for anything with `data-tip`, mouse and keyboard, also above sheets.
- **Group milestones.** "Together" on Your group, and a celebration once per person and browser.
  Totals only: never who did how much or who is missing.
- **Number tickers** on feed, goals, profile, workout totals and group totals.
- **Found by recording real frames** (`scripts/motion.mjs`), which stills had hidden: the first visit to
  a screen stalled about 350 ms, the page faded a second time after a card opened, and Back from Meal
  landed on Fitness. All fixed.
- **Found by slowing the CPU 4x and turning the GPU off:** returning to a long feed blocked for about
  640 ms, now about 280 ms. The background now lowers its resolution, then rests as a still picture,
  when frames keep arriving late. Moving cards switch themselves off on a device that proves slow.
- **Results:** unit 78 passed, backend 88 passed. `e2e`, `qa`, `appearance` and `contrast` pass in Edge.
  `preview` and `interactions` pass in Edge, Firefox and WebKit.
- **Main thread**, idle / pointer moving, feed at 1920: Focus 0 / 15%, Summit, Flow, Signal and Eclipse
  4 to 6 / 19 to 23%, Constellation 8 / 49%, Momentum 0.2 / 40%. 151 to 165 fps, no layout shift. These
  are higher than the first run. Other software was open this time, and the cause was not isolated.

## Follow-up: an interface that stands without its background

Judged with the background switched off.

- **Post art** drawn from logged data, one lead number per post, photos edge to edge.
- **Page openers** on Feed and Progress.
- **Condensed display face** for titles and big numbers across every screen, italic for milestones only.
- **Category color fills the card**, on trial. `--tint` in `PostCard.module.css` controls the strength.
- **Found on the way:** the first version crashed the tab in Edge, through an animated `color-mix()` fill.
  It now animates opacity.
- **The navigation mark waited for the new page**, up to 0.7 s in WebKit on the first visit to Progress. It now
  moves on the press.
- **Notifications** now say who did it. The name was missing.
- **Results:** unit 81 passed. `e2e`, `qa`, `appearance` and `contrast` pass in Edge. `preview` and
  `interactions` pass in Edge, Firefox and WebKit.

## Follow-up: several reactions, and waves

- **Several reactions per person on a post.** The author is still told once per person. The Cheerleader badge
  and the lines on Your group count posts cheered, not emoji. Chat messages keep one reaction per person.
- **Away card and waves** for anyone who hasn't logged for three days or more, rest days aside. One wave per
  person and quiet spell. Waves arrive as notifications under the "Reactions and waves" setting.
- Migration `e7a4c2d9518f`; 8 users, 954 posts, 1304 reactions intact. Backup:
  `backend/instance/backups/cavvie-before-waves.db`.
- One sample member is always quiet, so the preview shows the card.

## Follow-up: planning, search, calorie plan, macros

- **Workouts** wait for Start, or go on the calendar with a time. Finished ones can be logged without a clock.
  The rest timer is off by default, with its own length. Bodyweight moves ask for reps, and added weight is opt-in.
- **Custom exercises and stretches** pick muscles on the body, take other names, and show who made them.
- **Search** is one ranked matcher (`lib/search.ts`) on every list: aliases, typos, closest names.
- **Weigh-ins** are always shared. Ones that were private stay hidden, with the goals that rest on them.
- **Calories** come from height, latest weigh-in and a deficit or surplus (Mifflin-St Jeor, with a floor and no
  deficit for minors or underweight). **Macros** are optional, and all 257 library foods have them.
- Migration `f3b9d1c6a284`. Browser checks: `scripts/flows.mjs`.

## Follow-up: phone numbers

- **Sign-up asks for a phone number.** Older accounts are asked for theirs at the top of the feed until they add it.
- **The away card** names who hasn't checked in for 3 days and gives their number, with a text ready to send.
- Migration `a1c7e5b2d904`.

## Follow-up: calendar

- **Fixed:** any plan can be ticked off by hand, and stretching finishes its plan. Logging from a past day keeps that day.
  One week of a weekly plan can change without touching the others or its history. Plan notes show, the legend is complete,
  and there is a way back to today.
- **New:** week view with drag and Move, everyone's calendar, "I'm in" on other people's plans, copy last week, month summary, swipe between months, and a private calendar link (`/api/calendar/<token>.ics`, plans only).
- Migration `b6d4f0a9c317`.
- The link has not been tried in Google, Apple or Outlook calendars, which need the app to be online.

## Not done

- **Card and icon movement in Safari.** Playwright's WebKit crashes when a page changes inside a view
  transition, so every Apple browser gets the normal page change instead. The cause was not found.
- No real phone, real Safari or weak GPU has been tried. Slow devices were only simulated.
- With a 4x slower CPU, opening a post still takes about 0.3 s, and without a GPU motion runs at about 30 fps.
- The share of time spent on each phase was never tracked.
- The `motion` install in the repository root is unused and can be deleted.
