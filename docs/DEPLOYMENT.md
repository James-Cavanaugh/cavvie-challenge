# Deployment

## Deploy on Railway

Live at https://cavvie-challenge.up.railway.app. Every push to `main` builds the `Dockerfile` (the frontend, then
Flask with gunicorn) and goes live once `/api/health` answers. If the check fails, the old version stays up.

The project (app, PostgreSQL and the photo bucket) is described in
[`.railway/railway.ts`](../.railway/railway.ts). Pushing doesn't apply changes to that file. Do that yourself:

```bash
npm install             # once, in the repository root
railway config plan     # shows what would change
railway config apply
```

Secrets are never in the file. They are stored in Railway:

| Variable | Value |
| --- | --- |
| `FLASK_SECRET_KEY` | 64 random hex characters: `python -c "import secrets; print(secrets.token_hex())"` |
| `FLASK_VAPID_PUBLIC_KEY`, `FLASK_VAPID_PRIVATE_KEY` | for phone notifications: from `flask vapid-keys`. Never change them afterwards, or every device has to turn notifications on again. |

Each start runs `flask db upgrade` and the library seed before gunicorn. Railway wipes the app's own disk on every
deploy, so photos and backups go to the bucket.

**The first account** becomes the admin. Sign-up always needs an invite code, so make one and use it at `/join`:

```bash
railway ssh keys add                                  # once per computer
railway ssh --service web -- flask create-invite
```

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
  Sign-up: 20 an hour per IP. Invite codes are stored only as SHA-256 hashes.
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
