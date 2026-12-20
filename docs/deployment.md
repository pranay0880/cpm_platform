# Deploying Cadence by AAPMOR to Vercel

Cadence is a standard Next.js 16 app, so Vercel builds and runs it without a custom server. This guide covers the first deploy and the settings it depends on.

## What's in the repo for Vercel

| File | Purpose |
|---|---|
| `vercel.json` | Framework `nextjs`, install with `npm ci`, build with `npm run build` (`next build --webpack`). It also sets the **region** where the server code runs (see step 1). |
| `.vercelignore` | Keeps `.env*` files, `.next` and `node_modules` out of `vercel deploy` uploads from a laptop. |
| `package.json` → `engines.node: "22.x"` | Runs on Node 22 (Next 16 needs Node 20.9 or later). |
| `.env.example` | Every setting the app reads, with notes. It's now committed: `.gitignore` used to exclude it. |

## Before the first deploy

### 1. Put the server next to the database

Most pages make several MongoDB queries, so the distance between Vercel's servers and the database matters more than anything else for speed.

- In MongoDB Atlas, find the cluster's region (cluster overview, for example *AWS Mumbai ap-south-1*).
- In `vercel.json`, set `regions` to the closest Vercel region. It's currently `bom1` (Mumbai), on the assumption that the cluster is in India.

| Atlas region | Vercel region |
|---|---|
| Mumbai (ap-south-1) | `bom1` |
| Singapore (ap-southeast-1) | `sin1` |
| N. Virginia (us-east-1) | `iad1` |
| Frankfurt (eu-central-1) | `fra1` |

### 2. Let Vercel reach MongoDB Atlas

Vercel's servers don't have fixed IP addresses on standard plans. In Atlas → **Network Access**, add `0.0.0.0/0` (allow from anywhere), and rely on a strong database password. Create a separate Atlas database user for production, with read/write access to the `PMP` database only. Vercel's paid plans offer fixed outbound IPs if allowing all addresses isn't acceptable.

### 3. Sign-in: AuthX only

**Decision (2026-12-20):** AuthX is the only way to sign in. It only confirms who the person is (their EmpId). Whether they may use Cadence, and their role, comes from the `users` collection in our own database (`MONGODB_URI`): they must be active, with no last working date, and have an `AAP-SPM-*` access code.

- Set `AUTHX_LOGIN_URL` on Vercel. There is no signing secret: AuthX doesn't share its key, so tokens are read without checking their signature. **Anyone who knows the token format could sign in as any active employee**, so keep the site internal. Delete any old `AUTHX_JWT_SECRET` or `AUTHX_SKIP_SIGNATURE_CHECK` variables.
- After sign-in, AuthX sends people back to `<site address>/login?token=…`. Ask the AuthX admin to allow the production address, for example `https://cpm-platform.vercel.app`, or the custom domain you add later. Preview deployments have their own addresses and can't sign in unless those are allowed too.

## Deploy

1. Push the branch to GitHub (`origin` is `github.com/pranay0880/cpm_platform`).
2. In Vercel: **Add New → Project → Import** the repository. Vercel detects Next.js and reads `vercel.json`.
3. Add the environment variables (next section) **before** clicking Deploy.
4. Deploy. Every later push to the production branch deploys automatically, and other branches get preview addresses.

To deploy from a laptop instead: `npm i -g vercel`, then `vercel link` and `vercel --prod` from the project folder.

## Environment variables (Vercel → Project → Settings → Environment Variables)

| Name | Production value | Notes |
|---|---|---|
| `MONGODB_URI` | the production Atlas connection string | **Required.** Mark it *Sensitive*. |
| `MONGODB_DB` | `PMP` | **Required.** |
| `AUTHX_LOGIN_URL` | `https://authx.aapmor.com/` | **Required.** AuthX is the only sign-in. Add the deployed address to AuthX's allowed redirects. |
| `AUTHX_PROJECT_CODE` | `AAP-SPM` | Optional; this is the default. It's the prefix of the access codes in our own `users` collection, which decide who can use Cadence and their role. |
| `APP_TIME_ZONE` | `Asia/Kolkata` | Optional; this is the default. Vercel's servers run in UTC, so this keeps "today", due dates and sprint days correct. |
| `SMTP_HOST`, `SMTP_PORT` | e.g. `smtp.gmail.com`, `465` | Needed for email notifications. Port 465 uses TLS; 587 uses STARTTLS. |
| `SMTP_MAIL`, `SMTP_PASSWORD` | the sending account and its password | Needed for email. For Gmail use an **App Password**, not the account password. Mark the password *Sensitive*. |
| `EMAIL_FROM` | e.g. `Cadence <aapmorblogs@gmail.com>` | Optional; defaults to `Cadence <SMTP_MAIL>`. Gmail only keeps a different address if it's a verified "Send mail as" alias. |
| `TEAMS_WEBHOOK_SECRET` | a random string of 32+ characters | Needed to connect project Teams channels (Settings tab). It encrypts the saved webhook URLs: use the **same value** locally and on Vercel if they share a database, and don't change it later, or saved channels must be reconnected. Mark it *Sensitive*. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. |
| `APP_URL` | `https://cpm-platform-ecru.vercel.app` | Optional. Address used in Teams message links; defaults to Vercel's production domain. Set it if you add a custom domain. |
| `CRON_SECRET` | a random string of 32+ characters | **Optional for now.** When set, only Vercel Cron (which sends it automatically as `Authorization: Bearer …`) can run the daily reminders job. Without it the job is open to anyone; repeat runs send nothing twice. Mark it *Sensitive*. Generate one the same way as `TEAMS_WEBHOOK_SECRET`. |
| `MONGODB_DNS_SERVERS`, `NEXT_TEST_WASM_DIR` | *(don't set)* | Workarounds for local Windows machines only. |

Set the production variables for the **Production** environment. If previews should use a separate test database, give them a different `MONGODB_URI` in the **Preview** environment.

## Known limits on Vercel

- **Attachment size:** Vercel refuses request bodies over **4.5 MB**, so attachments are limited to **4 MB** per file (`MAX_ATTACHMENT_BYTES` in `src/lib/attachments/rules.ts`). Larger files would need uploads straight from the browser to object storage such as Vercel Blob. Profile pictures (1 MB limit) aren't affected.
- **Polling:** the bell (every 45 s), Board and Backlog (every 30 s) and planning poker (every 2 s while a session is open) each call the server. At our size that's well within Vercel's limits, but it does count towards function usage.
- **Daily job:** `vercel.json` runs `/api/cron/reminders` once a day at 03:30 UTC (about 9:00 IST). On the free (Hobby) plan Vercel may run it any time within that hour. It creates due-date and sprint reminders for everyone and emails them (design.md §7.9). When `CRON_SECRET` is set, only Vercel can trigger it (see the table above).
- **Email volume:** a normal Gmail account sends at most about 500 emails a day. Only important events are emailed, so that is plenty at our size.
- **Indexes:** each server instance creates the app's indexes when it first connects (`src/lib/db/indexes.ts`; a no-op when they exist). After restoring or copying a database you can also run `npm run db:indexes`, which lists any index it couldn't create.
- **Database connections:** the MongoDB client is created once per server instance and reused (`src/lib/db/mongo.ts`). Atlas free and shared tiers have connection caps. If you see "too many connections" under load, move to a dedicated tier or lower `maxPoolSize` in the connection string, for example `&maxPoolSize=10`.

## After deploying: smoke test

1. Open the production address and sign in with your work email. With AuthX later: you're sent to AuthX and come back signed in.
2. An email without an `AAP-SPM-*` access code is refused.
3. Open a board, move a card, and check that History records it.
4. Upload a small attachment (under 4 MB) and download it again.
5. Comment with an @mention, and check that the other person's bell shows it within 45 seconds.
6. As a Manager, open a project's **Settings** tab and pick its Scrum Masters. Do this for every project right after the first deploy with per-project Scrum Masters (design.md Q11): until a project lists someone, only Managers can run its sprints, close its work and start planning poker there.
7. As one of those Scrum Masters, open the dashboard and check that the panels show that project. In a project that doesn't list them, Create sprint and the Done column are not offered.

## Checked before writing this

`npm run build` (the same command Vercel runs) completes: 23 routes, no prerender errors, on Next.js 16.5.1 with Cache Components.
