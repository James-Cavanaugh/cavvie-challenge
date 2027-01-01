<div align="center">

<img src="frontend/public/icon.svg" alt="" width="88">

# Cavvie Challenge

**A private fitness app for one group of family and friends.**
Log it, cheer each other on, and keep showing up.

![React 19](https://img.shields.io/badge/React_19-20232a?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Flask](https://img.shields.io/badge/Flask_3-000000?logo=flask)
![Socket.IO](https://img.shields.io/badge/Socket.IO-010101?logo=socketdotio)

</div>

![The feed: who has checked in today, goals close to the finish, and a workout with the muscles it trained](docs/images/feed.webp)

Most fitness apps are built for strangers and leaderboards. This one is for the people you already know: a small,
invite-only group that logs workouts, stretches, weigh-ins and meals, plans the week together, and notices when
someone goes quiet. It encourages people and never shames anyone for a missed day.

**[Try it without an account](https://cavvie-challenge.up.railway.app/preview):** the Preview button on the sign-in page opens the whole app with a made-up group.
It runs entirely in your browser, and nothing you do there is sent anywhere.

## A look around

| Calendar | Progress |
| --- | --- |
| ![Month calendar with a summary and category icons on each day](docs/images/calendar.webp) | ![Streak, weekly report and weight chart](docs/images/progress.webp) |
| Plan the week, tick things off, drag plans between days and join someone else's. | Streaks, weekly and monthly reports, and weight, lift and calorie charts. |

![Your group: members joined by lines to the people they cheered this week](docs/images/group.webp)

It is designed for phones first and installs like an app.

![The feed, logging, calendar and profile on a phone](docs/images/phone.webp)

*Every person and number in these pictures is made up.*

## Everything in it

- **Logging:** workouts (strength, cardio and sports, with sets, reps, weight, distance and time),
  stretching sessions, weigh-ins, meals and daily calories. Every post can take a photo and be
  backdated. Day stats (steps, sleep, rest days) go in from the Log hub or the calendar.
- **Library:** 826 exercises, 149 stretches, 12 stretch routines and 257 foods on 11 shelves,
  each exercise and stretch with how-to steps. Members can add their own exercises and stretches.
  Admins can edit or archive anything.
- **Planned workouts:** build a workout, then start it or schedule it for a day and time, once or every week.
  A reminder arrives when it's time. Rest countdowns are off until a member turns them on.
- **Calendar:** month and week views, for one member or everyone. Plans can be ticked off, moved, copied from
  last week and joined ("I'm in"). A private link shows your plans in Google, Apple or Outlook calendars;
  they can only reach it when the app is hosted online.
- **Calories and macros:** the daily target follows height, the latest weigh-in and a chosen deficit or surplus.
  Protein, carbs and fat are optional.
- **Search:** knows other names ("RDL"), forgives typos and falls back to the closest names.
  Exercises and stretches members add show who made them.
- **Routines and saved meals:** build a routine from scratch or save a finished workout as one.
  Edit, reorder, share and copy routines. Saved meals can be renamed, corrected and shared.
- **Feed and chat:** reactions, comments, @mentions, live updates, group chat with replies, reactions and shared posts
  and routines. Admins can post announcements.
- **Progress:** streaks (planned rest days keep them alive), heatmap, weight, lift and calorie
  charts, weekly and monthly reports, goals with check-ins, and 32 badges. Every new
  personal best gets its own celebration in the feed.
- **Privacy:** new members share everything with the group. In Settings they choose whether calories, steps, sleep, height and
  rest days are shown. The API enforces it everywhere: posts, goal numbers, reports, meal items.
  Weigh-ins are always shared. Ones logged as private before that changed stay hidden.
- **Setup:** after sign-up, five short pages ask for height, birth year, sex, activity, eating goal,
  notifications and the look of the app, and a sixth shows how to put it on the home screen. It can be skipped, and Settings has every answer and a button to go through it again.
- **Preview:** a button on the sign-in page opens the app as Sam, in a made-up group, without an
  account. Each visit starts with the same setup pages. It runs entirely in the browser and never calls the API. Changes are kept in that
  browser only, and "Start over" erases them.
- **Notifications:** in the app and, once a member turns them on in Settings, on their phone or
  computer. Daily reminders and calendar plans included.

## Built with

- **Frontend** (`frontend/`): React 19, TypeScript, Vite, CSS Modules and Motion. Installable, with phone notifications (Web Push).
- **Backend** (`backend/`): Flask 3.1, SQLAlchemy 2, Socket.IO for live updates. SQLite locally, PostgreSQL in production.
- **Security:** invite-only sign-up, Argon2id passwords, CSRF tokens, rate limits, a strict Content Security Policy, and
  privacy settings enforced by the API. Uploaded photos lose their location data.
  [More on security](docs/DEPLOYMENT.md#security-notes).
- **Tests:** pytest, Vitest, and Playwright scripts that drive the real app at phone and desktop sizes.

Flask serves the built frontend, so there is one server to run.

## Run it locally

You need **Python 3.11+**. Node.js 20+ is only needed the first time, to build the frontend.

```bash
cd backend
python run.py
```

The first run:

1. creates `backend/.venv` and installs the Python packages,
2. writes `backend/.env` with a freshly generated secret key and a local SQLite database,
3. creates the tables (`flask db upgrade`) and the exercise, stretch and food library,
4. asks whether to load the **demo group** (a fictional family with four months of history)
   or to create your own admin account,
5. builds the frontend if `frontend/dist` is missing,
6. serves everything at **http://127.0.0.1:5000**.

After that, `python run.py` just starts the server. Other commands:

| Command | What it does |
| --- | --- |
| `python run.py serve` | Start without the first-run checks |
| `python run.py setup` | Re-run migrations and the library seed |
| `python run.py build` | Rebuild the frontend after changing it |

**Demo sign-in:** load the demo group and sign in as `sam`. `seed-demo` prints the
demo password; to choose it yourself, run
`flask seed-demo --password "your phrase here"` on an empty database. Sam is the admin.

### Inviting people

Sign-up needs an invite code and a phone number. Signed-in members see each other's numbers, and
the feed offers to text anyone who hasn't checked in for 3 days. Admins create codes under **Admin → Invites** (or
`flask create-invite` from `backend/`). Each one is shown once, so copy it then.
The invite link (`/join#CODE`) opens sign-up with the code filled in; `/join` alone asks for it. The very first account on an empty database becomes the admin.

## More

| | |
| --- | --- |
| [Development](docs/DEVELOPMENT.md) | Hot reload, tests, the preview's sample data, the exercise library |
| [Deployment](docs/DEPLOYMENT.md) | Railway, reminders, backups, security notes |
| [Design system](DESIGN.md) | Colors, type, motion and every component |
| [Original brief](docs/PROJECT.md) | What the app set out to be |

Part of the exercise and stretch library comes from
[free-exercise-db](https://github.com/yuhonas/free-exercise-db), which is in the public domain.
