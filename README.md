# Cadence by AAPMOR

Internal project and sprint management: projects, releases, sprints, backlog, board, tickets, approvals,
planning poker, reports, notifications (in-app, email, Microsoft Teams).

Built with Next.js 16 (App Router), React 19, Tailwind CSS 4 and MongoDB. Hosted on Vercel.

## Docs

| Doc | What it covers |
|---|---|
| [docs/design.md](docs/design.md) | What the product does and why: roles, permissions, rules, decisions, open questions |
| [docs/implementation.md](docs/implementation.md) | How it is built: architecture, code map, data model, each feature's mechanics, known gaps |
| [docs/deployment.md](docs/deployment.md) | Deploying to Vercel: environment variables, limits, smoke test |
| [AGENTS.md](AGENTS.md) | Rules for AI coding agents working in this repo |

## Run locally

Needs Node 22 or later and access to the MongoDB Atlas cluster (or any MongoDB replica set: the app uses
transactions, which a standalone server doesn't support).

1. Install dependencies:

   ```powershell
   npm ci
   ```

2. Copy `.env.example` to `.env.local` and fill in at least `MONGODB_URI` and `MONGODB_DB`. Every setting is
   explained in the file. Never commit `.env.local`.

3. Start the dev server and open http://localhost:3000:

   ```powershell
   npm run dev
   ```

   Select **Continue with AuthX** and sign in with your AAPMOR account. AuthX only confirms who you are:
   you get in if the `users` collection in our own database (`MONGODB_URI`) lists you as active with a
   Cadence (`AAP-SPM-*`) access code, or access given by an Admin on the Access page (see docs/implementation.md §7 and §8.15).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server (webpack) |
| `npm run build` / `npm start` | Production build and server; Vercel runs `npm run build` |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run db:indexes` | Creates the database indexes (the app also does this at start) |
| `npm run seed:release` | Demo release and sprint data |
| `npm run migrate:task-keys` | One-off migration to `P<n>-<serial>` ticket keys (already applied) |

People are imported from an AuthX export with
`node --env-file=.env.local scripts/import-authx-users.mts <export.json>`. **It replaces every user**, so roles
added by hand in the database are lost unless AuthX has them too.

## Before opening a pull request

```powershell
npm run typecheck
```

```powershell
npm run lint
```

```powershell
npm run build
```

Format with Prettier using `--single-quote --print-width 120`.
