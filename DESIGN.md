---
name: Cavvie Challenge
description: Private fitness and accountability network for family and friends. Log fast, get cheered, see progress.
colors:
  # Canonical values are OKLCH (see frontend/src/styles/tokens.css). Dark theme is the default.
  ground: "oklch(0.155 0 0)"
  surface: "oklch(0.205 0.003 113)"
  surface-raised: "oklch(0.25 0.004 113)"
  surface-high: "oklch(0.30 0.005 113)"
  line: "oklch(0.29 0.004 113)"
  line-strong: "oklch(0.54 0.006 113)"
  ink: "oklch(0.97 0.004 113)"
  ink-secondary: "oklch(0.82 0.006 113)"
  ink-muted: "oklch(0.68 0.006 113)"
  volt: "oklch(0.88 0.175 113)"
  volt-hover: "oklch(0.92 0.16 113)"
  volt-press: "oklch(0.82 0.17 113)"
  on-volt: "oklch(0.2 0.03 113)"
  ember: "oklch(0.79 0.16 58)"
  danger: "oklch(0.68 0.19 24)"
  cat-workout: "oklch(0.73 0.16 28)"
  cat-stretch: "oklch(0.80 0.11 188)"
  cat-weight: "oklch(0.75 0.12 268)"
  cat-meal: "oklch(0.83 0.13 82)"
  cat-calories: "oklch(0.75 0.15 350)"
typography:
  stat-xl:
    fontFamily: "Barlow Semi Condensed, Barlow, system-ui, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "'tnum'"
  stat:
    fontFamily: "Barlow Semi Condensed, Barlow, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.1
    fontFeature: "'tnum'"
  headline:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.2
rounded:
  xs: "6px"
  sm: "10px"
  md: "14px"
  lg: "20px"
  pill: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
  "12": "48px"
components:
  button-primary:
    backgroundColor: "{colors.volt}"
    textColor: "{colors.on-volt}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.volt-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "44px"
  chip:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.pill}"
    height: "36px"
    padding: "0 14px"
  chip-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
  input:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "48px"
  set-cell:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xs}"
    height: "44px"
  post:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "16px"
  nav-tab-active:
    textColor: "{colors.volt}"
---

# Design System: Cavvie Challenge

## 1. Overview

**Creative North Star: "The Kitchen-Table Locker Room"**

Cavvie Challenge is where a family's group text meets a training log. It should feel like the warm, slightly rowdy room where everyone checks in after the gym: familiar faces, quick high-fives, a whiteboard of who showed up this week. The interface is dark by default because it lives on phones in gyms at 6am and on couches at 10pm, and the brand color, a sunlit **volt chartreuse**, is the energy in that room. It marks the next action, the thing you just finished, and the days you showed up.

The system is **restrained with one loud voice**. Neutrals are near-black, chroma-free grounds with barely tinted surfaces. Volt carries primary actions, active navigation, completed sets, and the activity heatmap. Five category hues (workout, stretch, weight, meal, calories) are a deliberate data palette: they identify what kind of activity something is, always paired with an icon and a word. Everything else stays quiet so the people and their numbers carry the screen.

Borrowed patterns, own identity. From the references we take: the chronological social feed with inline stats and reactions (Strava), the set table with previous values and tap-to-complete rows (Hevy), progress charts with metric toggles (Hevy), compact goal summaries and award collections (Apple Fitness), and the contribution heatmap (GitHub). We reject their skins: no orange-on-black, no blue-on-white, no triple rings, no green squares.

This system explicitly rejects: hero-metric tile grids, nested cards, decorative gradients, glassmorphism, oversized page headings, tracked uppercase eyebrows, airy marketing whitespace, gym-bro all-caps intensity, and diet-app shame red.

### Layout and spacing

- **4px base grid.** Spacing tokens `--space-1` (4) through `--space-12` (48). Rhythm comes from varying gaps: 4–8px inside a component, 12–16px between related items, 24–32px between groups. Never pad everything identically.
- **Density: standard-plus.** Phone screens show real content above the fold: a feed post with its stats visible, a full exercise block with four sets. Page titles are 24px, not 40px.
- **Content widths.** Feed and chat columns cap at 640px. Progress dashboard uses a two-column grid on wide screens. Body prose caps at 65ch.

### Responsive behavior

Mobile-first. Breakpoints: `sm` 480px, `md` 768px, `lg` 1024px, `xl` 1280px.

- **< 768px (phone):** sticky top app bar (title + 1–2 icon actions), content in a single column that runs edge to edge with 16px gutters, fixed bottom tab bar (Feed, Progress, Log, Chat, You) with the Log tab as a filled volt pill. Logging flows open as full-screen routes with a sticky bottom action bar. Safe-area insets respected top and bottom.
- **768–1023px (tablet):** same structure, content column centered at 640px, bottom bar remains.
- **≥ 1024px (desktop):** bottom bar is replaced by a 248px left rail (logo, nav, a large "Log activity" button, current user). The feed stays one 640px column under the today opener, with scrolling filter chips. Logging flows render in the main column with the action bar docked to the column, not the window. Hover states are added; nothing depends on hover.
- **≥ 1280px (wide desktop):** the feed gains a 288px right rail (goals close to done, and a button to log). Filter chips tighten (11px side padding, 6px gap) so all seven sit on one line; the right rail only appears once the feed keeps at least 640px beside it.
- No horizontal page scroll at any width. Chip rows scroll horizontally inside their own track with edge fade-free overflow and visible scroll snapping.

**Key Characteristics:**
- Dark, chroma-free ground; one luminous volt brand color.
- Category hues as a functional data palette, never decoration.
- Big touch targets (44px minimum, 48px for primary actions).
- Numbers in a semi-condensed tabular face; everything else in one friendly grotesque.
- Flat surfaces separated by tone, not shadows.
- One ambient scene behind everything, chosen by the member. Content stays solid in front of it.

### Themes and palettes

Three independent choices, all under Settings > Appearance, saved to the account:

- **Theme** (`data-visual`): Summit (default), Flow, Signal, Constellation, Eclipse, Momentum, or Focus, which has no background at all. A theme changes only the ambient layer. Scenes live in `frontend/src/ambient/scenes`, one lazy chunk each, drawn by one shared engine.
- **Brightness** (`data-theme`): dark by default. Light puts white surfaces on a soft gray ground.
- **Palette:** Original lime, seven presets, or a custom accent. `theme/palettes.ts` derives every brand and neutral token in OKLCH and enforces contrast. Category hues never change with the palette. The Volt values below describe the default.

**The Quiet Column Rule.** The scene is strongest in the margins. `.page` lays a feathered veil behind the content column, and any surface holding text is opaque (`--volt-surface`, not `--volt-soft`, for accent cards).

## 2. Colors: The Volt Room Palette

One luminous chartreuse on a near-black ground, with five category hues used as labels for data.

### Primary
- **Volt** (`oklch(0.88 0.175 113)`): primary buttons, the active tab, completed set rows, checkmarks, progress fill, heatmap ramp, and the "you" highlight. Text on volt is always **On-Volt** (`oklch(0.2 0.03 113)`), a deep olive-black, never white. Hover lightens to `oklch(0.92 0.16 113)`; press darkens to `oklch(0.82 0.17 113)`.
- **Volt Soft** (`oklch(0.88 0.175 113 / 0.14)`): selected-chip tint, completed-row background, "you reacted" state.

### Secondary
- **Ember** (`oklch(0.79 0.16 58)`): streaks only. The flame and its day count. Its scarcity is what makes a streak feel special.

### Category palette (functional)
Each category always appears as icon + label + hue. Used for category badges, chart series, and the left glyph on posts. Each has a `-soft` variant at 16% alpha for badge backgrounds.
- **Workout Coral** (`oklch(0.73 0.16 28)`), icon dumbbell.
- **Stretch Aqua** (`oklch(0.80 0.11 188)`), icon person-stretching.
- **Weight Periwinkle** (`oklch(0.75 0.12 268)`), icon scale.
- **Meal Honey** (`oklch(0.83 0.13 82)`), icon utensils.
- **Calories Rose** (`oklch(0.75 0.15 350)`), icon flame-kindling.

### Neutral
- **Ground** (`oklch(0.155 0 0)`): app background. Pure, chroma-free.
- **Surface** (`oklch(0.205 0.003 113)`): posts, panels, sheets.
- **Surface Raised** (`oklch(0.25 0.004 113)`): inputs, chips, set cells, secondary buttons, message bubbles from others.
- **Surface High** (`oklch(0.30 0.005 113)`): hover and pressed states on raised elements.
- **Line** (`oklch(0.29 0.004 113)`) and **Line Strong** (`oklch(0.40 0.006 113)`): dividers and input borders (strong meets 3:1 against Surface for component boundaries).
- **Ink** (`oklch(0.97 0.004 113)`): primary text. **Ink Secondary** (`oklch(0.82 0.006 113)`): supporting text. **Ink Muted** (`oklch(0.68 0.006 113)`): timestamps, placeholders, table headers. Muted holds ≥ 4.5:1 on Surface Raised.
- **Danger** (`oklch(0.68 0.19 24)`): destructive actions only (delete post, discard workout). Never used for "over calorie target".

### Light theme
Available from the profile settings. Ground becomes pure white, surfaces step down in 3% lightness, Ink becomes `oklch(0.2 0.01 113)`. Volt fills keep On-Volt text; volt used as **text or icon** on light swaps to **Volt Deep** (`oklch(0.5 0.13 122)`) to hold contrast. Category hues shift to darker variants (L ≈ 0.52) for text use.

### Named Rules
**The One Voice Rule.** Volt is the only saturated color on any surface that is not category data. If two volt things compete on one screen, one of them is wrong.

**The No Shame Rule.** Going over a calorie target, missing a day, or gaining weight is shown in neutral ink, never in Danger. Progress is celebrated; setbacks are just data.

**The Never Color Alone Rule.** Category, completion, and privacy are always encoded with an icon or text in addition to hue.

## 3. Typography

**UI Font:** Barlow (with system-ui, sans-serif)
**Numeric Font:** Barlow Semi Condensed (with Barlow, system-ui), tabular figures
**Display Font:** Barlow Condensed 600 and 700 (`--font-display`), for titles and the one big number

**Character:** Barlow is a slightly rounded grotesque drawn from highway signage: sporty and sturdy without being aggressive, and very readable at small sizes for older eyes. Its semi-condensed sibling sets numbers (weights, reps, streaks, calories) so stats pack tightly and line up in tables, giving data a scoreboard feel while staying in the same family.

### Hierarchy
- **Display XL** (Condensed 700, 104 to 176px): the page opener's number on Progress. One per page.
- **Display LG** (Condensed 700, 52 to 68px): the lead number of a post or a chart panel, and today's count on the feed. One per card.
- **Display MD** (Condensed 700, 32 to 40px): page titles in the top bar and milestone headlines.
- **Display SM** (Condensed 700, 28px): post titles, and the unit beside a lead number.
- **Section** (Condensed 600, 22px): panel titles, day labels, sheet titles.
- **Stat** (Semi Condensed 600, 22px, 1.1, tabular): inline post stats, set values, summary figures.
- **Title** (600, 18px, 1.3): exercise names and list headings, in Barlow.
- **Body** (400, 16px, 1.5): post captions, chat messages, descriptions. Max 65ch.
- **Body Small** (400, 14px, 1.45): meta lines, helper text, secondary rows.
- **Label** (600, 13px, 1.2, sentence case): chips, tab labels, table column headers, badges. No tracked uppercase.

### Named Rules
**The Three Widths Rule.** Condensed announces, Semi Condensed counts, normal width talks. Captions, buttons, labels and chat never use the display face.

**The Italic Is Earned Rule.** Condensed italic appears only on milestones: a goal reached, a streak, an award.

**The Sentence Case Rule.** All labels, buttons, and headings use sentence case. No all-caps UI text; numbers provide the energy.

**The Numbers Get Their Own Face Rule.** Any number a user would compare (weight, reps, sets, calories, durations, streaks) uses the numeric font with tabular figures. Timestamps and counts in prose do not.

## 4. Elevation

Flat by default. Depth comes from tonal layering: Ground, then Surface, then Surface Raised, then Surface High, each a step lighter. Shadows appear only on elements that float above content and need separation from moving content beneath them.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 8px 24px oklch(0 0 0 / 0.45), 0 1px 0 oklch(1 0 0 / 0.04) inset`): bottom sheets, menus, the reaction picker, toasts.
- **Bar** (`box-shadow: 0 -1px 0 var(--line)`): the bottom tab bar and sticky action bars, a hairline instead of a shadow.

### Named Rules
**The Flat-At-Rest Rule.** Posts, panels, and list rows never cast shadows. If something needs separation at rest, use a tone step or a hairline.

## 5. Components

### Buttons
Tactile and confident: fully rounded pills with a press-down scale.
- **Shape:** pill (`999px`). Icon-only buttons are 44px circles.
- **Primary:** Volt fill, On-Volt text, 600 weight, 48px tall, 20px horizontal padding. One per view.
- **Secondary:** Surface Raised fill, Ink text, 44px tall.
- **Ghost:** transparent, Ink Secondary text; hover fills Surface Raised.
- **Danger:** Surface Raised fill with Danger text; confirmation required.
- **States:** hover lightens (180ms), active scales to 0.97 (120ms), focus shows a 2px Volt ring offset 2px from the Ground, disabled drops to 40% opacity with a not-allowed cursor (a disabled primary goes neutral instead: Surface Raised fill, Ink Muted label, because faded Volt reads as a broken color rather than "not yet"), loading swaps label for a spinner and keeps width.

### Chips
- **Filter chips:** 36px tall pills, Surface Raised fill, Ink Secondary text, optional leading category icon. Selected: Ink fill with Ground text (high contrast, not another hue) and a check.
- **Category badge:** small 24px pill with category-soft fill, category-colored icon and label. Read-only.
- **Muscle tags:** text pills at Body Small size, Surface Raised fill. Primary muscles take the workout category tint; secondary muscles stay neutral.
- **Body map glyph:** the same drawn body as the post art, in small. It shows the side where the main muscles are, with primary muscles in the category color at full strength and secondary at 45%, over a Line Strong outline. From 64px up it also draws the resting muscles.

### Page openers
Feed and Progress each start with one large, unboxed moment. Everything below it is quieter.
- **Feed:** how many are in today, with every face at 72px. Those who are in get a ring and a glow. Those who are not look normal: never dimmed, never marked.
- **Progress:** the streak, or active days when there is no streak, over a curve of activities per week.
- **Away card:** when someone hasn't logged for three days or more, the unfiltered feed opens with an ember-tinted card. Others see "Check on Tom", the line "Tom hasn't checked in for 3 days. Text them at (312) 555-0104", a Volt Text button that opens a ready message, and a Wave button. The person sees "Good to see you", who waved, and a way to log something small. Members without a number get a form for it above the card. It stays until they log. Rest days don't count toward the three. It always says 3 days, never the exact count, and faces are never dimmed.
- Chart fills fade to nothing, because the axis does not start at zero and a solid area would exaggerate the change.

### Posts (feed items)
The only "card" in the system, and it never contains another card.
- **Tint:** the category color is mixed 14% into the surface, over the whole card. The badge steps back toward neutral so its text keeps 4.5:1. The weight and strength panels on Progress and the choices on Log follow the same idea.
- **Art** (`src/art/PostArt.tsx`): drawn from what was logged. Muscles light up by share of the work, a track shows distance, a figure holds the longest stretch, a plate splits by calories, a dial shows the change in weight, a ring shows calories against the target. It is decorative, so the same facts are always in text. Hidden numbers draw a blank dial or equal slices. A photo on a workout or a meal does not remove the numbers.
- **Never animate a `color-mix()` fill** built from `currentColor` and a calculated percentage: it crashed the tab in Edge. Animate opacity.
- **Shape:** 20px radius on ≥ 768px; edge-to-edge with 8px Ground gaps on phones so the feed reads as a stream.
- **Anatomy (top to bottom):** avatar + name + category badge + relative time and an overflow menu; optional photo, edge to edge; title and caption; one lead number, with up to 3 smaller stats below it and the art beside them; content summary (exercises with best set, foods with calories, stretches with holds); reaction bar.
- **Celebration posts** (goal reached, achievement, streak milestone): solid accent card, a dark glyph disc, a condensed italic headline, and the same reaction bar. No confetti at rest; a one-time burst when the user reacts.
- **Reaction bar:** stacked reaction summary ("🔥 4 · 💪 2"), comment count, and two 44px actions: React (opens a 6-emoji picker: 🔥 💪 👏 ❤️ 😂 🎉) and Comment. A person can leave several different emoji on a post, so the picker stays open until React or Escape closes it. Your own reactions are shown with Volt Soft fill.

### Inputs and fields
- **Style:** Surface Raised fill, 1px Line Strong border, 10px radius, 48px tall, 16px text (prevents iOS zoom). Labels always visible above the field in Label style.
- **Focus:** border becomes Volt and a 3px Volt Soft ring appears.
- **Error:** Danger border plus a message below the field with an icon. Disabled: 40% opacity.
- **Number steppers:** used for weight, reps, sets, and minutes. Big centered Stat value with 44px minus/plus buttons; the value is also directly editable with a numeric keyboard (`inputmode="decimal"`).

### Set table (workout logging)
- Columns: Set, Previous, lb, Reps, ✓. Row height 48px. Previous shown in Ink Muted ("135 × 8").
- Value cells are Surface Raised inputs. Empty cells show the previous value as placeholder so tapping ✓ on an untouched row accepts last time's numbers (Hevy's best idea, kept).
- Completed row: Volt Soft background, the checkbox fills Volt with an On-Volt check. Warm-up sets are labeled "W" in Ember-free Ink Secondary.
- "Add set" is a full-width secondary button under the table.

### Moving between screens
- An element that exists on both screens may travel (`motion/morph.ts`): a post card, an activity icon. Nothing else does.
- 300 ms at most, never holding up the navigation. Off with reduced motion, in Apple's engine and on slow devices.
- Steps slide forward from the right and back from the left.

### Navigation mark
- The mark behind the current item slides between fixed slots in CSS. Never use a Motion `layoutId` inside a sticky or fixed bar: the scroll reset of a new page reads as movement.

### Returning to a page
- Show the last known content at once and refresh it quietly. Numbers count up on every visit.
- Reserve the space of anything still loading, so nothing below it jumps.

### Tooltips
- `data-tip`, never `title`. It repeats the control's accessible name and adds nothing a touch user would miss.

### Chat messages
- Actions appear beside a bubble on hover; touch shows one quiet button that opens them all.
- A reply quotes at most two lines of the original.

### Group milestones
- Totals of the whole group only. Never show shares, rankings or who is missing.

### Navigation
- **Bottom tab bar (phone/tablet):** 64px plus safe area, Surface background with a hairline top border. Five tabs with icon + label (Label style). Active tab: Volt icon and label. The center Log tab is a 48px Volt pill with a plus icon and the label "Log".
- **Left rail (desktop):** 248px, Ground background, logo at top, nav items as 44px rows with icon + label, active row in Surface Raised with Volt icon. A primary "Log activity" button and the signed-in user at the bottom.
- **Top app bar (phone):** 56px, sticky, Ground with a hairline when scrolled. Title in Title style, actions as 44px icon buttons. Logging flows use a back chevron on the left and the step title centered.

### Chat
- Others' messages: Surface Raised bubbles, left-aligned with avatar and name on the first message of a run. Mine: Volt Soft bubbles, right-aligned, no avatar.
- Mentions render as Volt-colored `@name` text. Referenced posts render as a compact inline preview (category glyph, title, one stat) inside the bubble, not as a full post.
- Composer: 48px rounded field with "@" and "attach post" buttons; typing "@" opens a member picker above the composer.
- "Rosa is typing…" floats just above the composer in a Surface Raised pill, so the thread never moves.
- Resting the mouse on a mention, or tabbing to it, shows a small card: avatar, name, relation and focus, today's check-in, streak. A tap opens the profile.

### Sign-in and sign-up
- One centered column (max 420px) on Ground; on wider screens it sits in a Surface card with Radius Large. Logo, Headline title, one line of Ink Secondary intro, then the form.
- Password fields have a show/hide eye button inside the field's right edge. The invite code field uses the numeric font with wide letter-spacing and upper-cases as you type.
- Errors appear in Danger beside the field that caused them, plus one live-announced line above the submit button. A rate-limited try says to wait, never "error 429".
- The forced "Choose a new password" screen (after an admin reset) reuses the same layout and offers "Sign out instead".
- A quiet "Preview" button sits at the top right of the sign-in page.

### Setup questions
Code: `screens/setup/`. Shown after sign-up, at each visit to the preview, and from Settings.
- One question per page: header with a segmented Volt progress bar and "Skip setup" on every page, footer with Back and Continue and the line "You can change this later in Settings."
- The old page slides out, then the parts of the next one slide in one after another, the way you are going. Header and footer stay put.
- Each page saves on Continue. Pages are history entries, so the browser's Back works and a reload stays put.
- Pick-one answers are full-width rows with a tick; the chosen one gets a Volt outline on Volt Surface.
- The home screen page comes after the last question, with its message in large type on a Volt block. It shows steps for the phone in hand, or one button where the browser can install. Skipping setup on a phone still lands here. It is left out when the app runs from its icon.
- The last question changes the real theme and palette live, beside a sample post. The closing page sums up the answers and says where Settings is.

### Preview
- A slim strip above every page says this is a sample group and offers "Start over" and "Sign in". Phones show only "Sign in" there; "Start over" is in Settings.

### Calendar
Code: `screens/Calendar.tsx` and `screens/calendar/`; the day math is in `lib/calendar.ts`.
- **Whose and which:** chips for You, Everyone and each member, and a Month/Week switch. It all lives in the URL (`who`, `view`, `day`).
- **Summary** over the grid: active days, workouts, plans done, best streak; for the group, people active and days everyone was in. Numbers count up. A stretch that hasn't started yet only says what is planned.
- **Month cells** (Monday first) take more Volt the more was logged. Marks are category icons where there is room and 7px dots on phones, three at most, then "+n". An open plan is a dashed outline that turns into a filled mark once done. Rest days get a bed. Today's date sits in a Volt pill; the selected day has a 2px Ink ring. The legend names only the marks in use, so color is never alone.
- **Streak** is a number in the summary only. A rest day keeps it going without adding to it.
- **Group month:** faces of who logged something, faded for who has a plan ahead. Plans other people missed are not shown.
- **Day panel** (sticky on desktop, below the grid on phones): plans with a round tick button, notes, who is in, and Start or "Log it"; then posts; then day stats folded into one row.
- **Week:** seven columns, or a list on phones. A mouse drags a plan to another day. The Move sheet does the same for touch and keyboards. Moves and copied weeks can be undone from the toast, except a move other people were told about.
- **Weekly plans** are edited for "Only Fri, Jan 1" or "This and later". Earlier weeks never change.
- Arrow keys and Page Up/Down walk the month; a swipe changes the month or week.

### Notifications, search and settings
- **Notifications:** grouped by day. Each row has the actor's avatar with a small category-tinted kind badge (reaction, comment/mention, goal/achievement, reminder/plan), the text, and a relative time. Unread rows sit on Surface with a 10px Volt dot. Opening the list clears the badge on the bell (header on phones, rail on desktop).
- **Search:** a sticky pill-shaped field (Volt focus ring) with filter chips (Everything, Posts, People, Library). Results come in sections: people, library (routines and saved meals with a Volt "Start"/"Log it" action, exercises as plain rows), then full post cards.
- **Settings:** sections of Toggle rows on Surface cards: who sees what (one toggle per private metric), notifications (with reminder hour), calories and macros, rest timer, time zone, theme, and account actions. Each toggle saves on change and rolls back with a toast if the server refuses.

### Planning, muscles and food
- **Workout phases** (`WorkoutLogger.tsx`): plan, live, after. The clock and the check column exist only in live. One Volt action per phase: Start workout, then Finish.
- **Muscle picker** (`MusclePicker.tsx`): the body figure, front and back. A main muscle takes the category color, a helping one half of it. Chips below say and do the same for keyboards and screen readers.
- **Made by** (`MadeBy.tsx`): a Volt Soft pill beside anything a member added.
- **Macros:** protein, carbs and fat use `--macro-*`, always with their names. Bars stop at full. Going over is never a warning.

### Admin
- Totals strip (members, posts, messages), then a segmented control: Members, Invites, Library, Backups.
- Member rows show tags (You, Admin, Off, Reset pending) and one "Manage" button that opens a sheet of labelled actions, never a row of bare icons. A reset shows the temporary password once in a copy box.
- A new invite code is shown once in a Volt Soft panel with a copy button and the `/join` link. The list shows only the last four characters.

### Progress visuals
- **Activity heatmap:** 18 weeks (since the group started) × 7 days of 12px rounded squares (3px radius, 3px gap); intensity ramp from Surface Raised through four Volt steps. Month labels above, Mon/Wed/Fri on the left, "Less … More" legend. Each square has a tooltip and accessible label ("Tue Dec 16: 2 activities").
- **Line charts (Recharts):** 2px line in the relevant category color, no area fill gradient, dotted Line gridlines, tabular axis labels in Ink Muted. Metric toggles above as chips (Heaviest weight, Est. 1RM, Volume, Reps).
- **Goal progress:** 8px tall rounded track in Surface Raised with Volt fill, current/target in Stat style to the right.

### Interaction and motion
- **Durations:** 120ms (press), 180ms (hover, toggle), 240ms (sheets, route content fade), 320ms (celebration). Easing `cubic-bezier(0.22, 1, 0.36, 1)` (ease-out-quint). Springs come from `motion/tokens.ts`: `snap` for selection, `settle` for layout, `pop` (a slight overshoot) for earned moments only.
- **Who animates:** entrances are CSS, so content shows even before Motion loads. Motion handles layout, exits and springs. Endless loops never run on Motion: they are CSS or the ambient engine.
- **Celebrations** (`motion/Celebration.tsx`): the server's own milestones for goals, streaks, records and awards, plus the moment the whole group has checked in. A card and one confetti burst, never blocking. Nothing celebrates eating less or losing weight quickly.
- **The authored moment:** after you post, the feed opens with your new post landing at the top. It rises 16px into place (320ms), then a 2px Volt ring breathes out to 10px and fades (1.4s). A backdated post scrolls into view first. The landing plays once; Back does not replay it.
- **What else moves:** set completion (row tint fades in, check scales 0.6 to 1), reaction added (emoji pops once and the count ticks), bottom sheets slide up 24px with fade, toasts slide up from above the tab bar. Route changes crossfade content only.
- **Reduced motion:** all of the above become instant state changes or opacity-only fades.
- **Feedback:** every log submission ends with a toast ("Posted to the feed") and lands the user on the feed with their new post at the top. Drafts autosave to local storage on every change; reopening a logging flow restores the draft with a "Draft restored · Discard" banner.
- **Bottom sheets over modals:** pickers (exercises, stretches, saved meals, reactions) are bottom sheets on phone and anchored popovers or centered dialogs on desktop, built on the native `<dialog>` element.

## 6. Do's and Don'ts

### Do:
- **Do** keep one primary Volt action per view, placed in the sticky bottom action bar on logging screens.
- **Do** pair every category hue with its icon and label.
- **Do** show previous values next to every set input so people know what to beat.
- **Do** show a lock icon and "Only you" beside any private number (calories, macros, an old private weigh-in).
- **Do** use first names and faces everywhere; this is a group of people who know each other.
- **Do** keep page titles at 24px or smaller and let content start high on the screen.
- **Do** use the numeric font with tabular figures for every comparable number.

### Don't:
- **Don't** build hero-metric tile grids, identical icon-card grids, or nested cards.
- **Don't** use gradients, glass blur or glow on content surfaces, and never gradient text. They belong to the ambient layer; the one exception is the check-in halo on the group constellation.
- **Don't** use colored side-stripe borders on posts or alerts.
- **Don't** use tracked uppercase eyebrows or numbered section markers.
- **Don't** use Danger red for calorie overages, weight gain, or missed days.
- **Don't** use emoji as icons. UI icons are Lucide SVGs and anatomy is the body map glyph. Emoji appear only as content people choose: reactions and what they type.
- **Don't** copy reference identities: no Strava orange, no Hevy blue, no Apple rings, no GitHub green.
- **Don't** depend on hover for any function; every action is reachable by tap and keyboard.

### Verification

`npm run contrast` (frontend/scripts/contrast.mjs) computes WCAG ratios for the key token pairs in both themes, including category text on its own tinted badge. Every pair passes: 4.5:1 for text, 3:1 for Line Strong, which outlines inputs and unchecked set circles. Re-run it after any token change. `theme.test.ts` holds every preset and a set of extreme custom colors to the same ratios. `node scripts/appearance.mjs <url>` checks theme switching, persistence, account sync, leaks and reduced motion; it writes to the account, so use a disposable database. `node scripts/perf.mjs <url>` measures each theme. `/theme-lab` on the dev server compares themes side by side and is left out of production builds unless `VITE_THEME_LAB=1`. `npm run qa` (frontend/scripts/qa.mjs) loads 24 routes at 320, 390, 768, 1024 and 1440px and fails on sideways scroll or any console error. `node scripts/e2e.mjs` drives the real app against the Flask server: sign-in, posting, editing, comments, chat, calendar plans and day stats, goals and check-ins, settings, admin invites, and invite sign-up, at phone and desktop sizes.
