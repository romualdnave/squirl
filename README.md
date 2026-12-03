# Squirl

A monthly budget shared by a household of two: budgeted lines, payments,
the month's delta, the split between both partners and the shared treasury.

Angular (standalone components, signals, zoneless) on top of Supabase
(Postgres with row level security, Auth, Realtime), deployed on GitHub Pages.

## Getting started

```sh
npm install
SUPABASE_URL=https://<project>.supabase.co SUPABASE_ANON_KEY=<anon key> npm start
```

Without these two variables the app starts on a configuration screen.
They are read at build time by `scripts/write-env.mjs`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm start` | Development server on http://localhost:4200 |
| `npm run build -- --base-href /squirl/` | Production build in `dist/squirl/browser` |
| `npm test` | Unit tests (Vitest) |
| `npm run e2e` | End-to-end tests (Playwright, mobile viewport), against the local Supabase stack |

## Database

The schema lives in `supabase/migrations`, its tests (pgTAP) in
`supabase/tests`. With Docker and the Supabase CLI:

```sh
supabase db start   # local Postgres with the migrations applied
supabase test db    # database tests
```

For the end-to-end tests, start the full stack and point the app at it:

```sh
supabase start
export SUPABASE_URL=http://127.0.0.1:54321
export SUPABASE_ANON_KEY=<anon key printed by supabase status>
npm run e2e   # reads the emailed codes from the local mail catcher (Mailpit)
```

Every table has row level security: an account belongs to one household and
sees only its data. A month is locked once it is over and the next month has
been prepared; only the household creator can unlock it, until midnight.
Operations that take several steps (creating a household, inviting, joining,
preparing a month, unlocking) are SQL functions.

## Accounts

An account is mandatory: email, password and first name, confirmed by a
6-digit code sent by email (no links, so any device works). The templates live
in `supabase/templates`; see its README for the hosted project. An invitation
link (`#/join/<code>`) opened without an account leads to the sign-up, and the
account joins the household as soon as its code is confirmed.

## Conventions

- Code, comments, commits and this README are in English. The interface
  follows the browser language (French or English); every string lives in
  `src/app/core/i18n/messages.ts`.
- Money is handled in integer cents (`src/app/core/money.ts`). Amount fields
  accept simple arithmetic such as `70,99-16`.
- Never commit a real budget workbook: tests use anonymised fixtures only.

## Deployment

Every push to `main` is deployed to GitHub Pages by
`.github/workflows/deploy.yml`, which needs the repository variables
`SUPABASE_URL` and `SUPABASE_ANON_KEY` and Pages set to "GitHub Actions".
