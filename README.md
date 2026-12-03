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
| `npm run e2e` | End-to-end tests (Playwright, mobile viewport) |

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
