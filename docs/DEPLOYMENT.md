# Deployment

## Deploy on Railway

The repo root has a `Dockerfile` (builds the frontend, then runs Flask with gunicorn) and
`railway.toml` (health check at `/api/health`).

1. Create a project from this repo and add a **PostgreSQL** database.
2. Add a **Bucket** for photos and backups. Railway's disk is wiped on every deploy, so
   without a bucket photos and backups are lost; the app logs a warning at start-up when
   it runs on Railway without one.
3. Set these variables on the app service:

   | Variable | Value |
   | --- | --- |
   | `FLASK_SECRET_KEY` | 64 random hex characters: `python -c "import secrets; print(secrets.token_hex())"` |
   | `FLASK_SQLALCHEMY_DATABASE_URI` | `${{Postgres.DATABASE_URL}}` |
   | `FLASK_SESSION_COOKIE_SECURE` | `true` |
   | `FLASK_REMEMBER_COOKIE_SECURE` | `true` |
   | `FLASK_PROXY_FIX` | `1` |
   | `FLASK_S3_BUCKET`, `FLASK_S3_ENDPOINT_URL`, `FLASK_S3_ACCESS_KEY_ID`, `FLASK_S3_SECRET_ACCESS_KEY` | from the bucket's credentials |
   | `FLASK_VAPID_PUBLIC_KEY`, `FLASK_VAPID_PRIVATE_KEY`, `FLASK_VAPID_SUBJECT` | for phone notifications: run `flask vapid-keys` once and paste its output. The subject is a `mailto:` address push services can reach. Never change the keys afterwards, or every device has to turn notifications on again. |

4. Deploy. Each start runs `flask db upgrade` and the library seed before gunicorn.
5. Create the first admin from the service shell: `flask create-admin yourname`.

**Reminders:** add a second cron service on the same image, every hour (`0 * * * *`), with
the command `flask send-reminders`. It creates each member's evening "nothing logged yet"
reminder and today's calendar plans, and pushes them to their devices. Without it, reminders
still appear in the app, but only when the member opens it. `python run.py serve` also checks every
minute for plans whose start time has come. Under gunicorn, run the cron more often (`*/5 * * * *`)
if start times should be announced on time.

**Backups:** add a Railway cron service on the same image with the command
`flask backup` (daily is plenty). Each run writes a gzipped JSON snapshot and copies it
to the bucket, keeping the latest 14 (`FLASK_BACKUP_KEEP`). Admins can also run one from
**Admin → Backups**. To restore, point a fresh, migrated database at
`flask restore <file>`.

The app runs as **one gunicorn worker with 32 threads** on purpose: Socket.IO rooms and
the in-memory rate limiter live in that one process. To scale past one worker, add Redis
for both (`FLASK_RATELIMIT_STORAGE_URI` and a Socket.IO message queue).

## Security notes

- Passwords: Argon2id, 10+ characters, common and username-based passwords refused.
  Unknown usernames take as long as wrong passwords.
- Login: 8 tries a minute and 40 an hour per IP, plus 10 per 15 minutes per username.
  Sign-up: 5 an hour per IP. Invite codes are stored only as SHA-256 hashes.
- Sessions: HttpOnly, SameSite=Lax cookies (Secure in production); "keep me signed in"
  lasts 60 days. Changing a password, an admin reset, or "sign out everywhere"
  revokes every other session.
- Every write needs a CSRF token; every JSON body is validated server-side and
  unknown fields are rejected.
- Privacy settings are enforced by the API: a hidden calorie or step number never
  leaves the server for other members.
- Uploads: images only, 10 MB max, re-encoded to WebP (which drops EXIF and GPS data),
  served only to signed-in members.
- The preview holds only fictional data. The API still answers 401 to anyone not signed in.
- A strict Content Security Policy, `nosniff` and `X-Frame-Options: DENY` on every response.
- Web Push subscriptions must be `https://` endpoints and are tied to the signed-in member;
  dead ones are removed when the push service reports them gone.
