# ArmorHQ Dashboard

Dana asked for one thing: a fast Monday-morning answer to whether her floor is improving, plus a clear shortlist of reps worth coaching first. This implementation turns the homepage into that operating view and exposes the same reporting data through thin API routes.

## What I built

- A live dashboard at `/` centered on the rolling last-7-days connected-call count.
- Four live reporting endpoints:
  - `/api/weekly-digest`
  - `/api/weekly-digest.csv`
  - `/api/agents/[id]/scorecard`
  - `/api/teams/[name]/summary`
- A shared reporting/data layer in `src/lib/db.ts` so the UI and APIs use the same query logic.
- A small Vitest suite for the metric-calculation logic.

## Product decisions

### 1. Put Dana's Monday number first

The first card on the page is the non-negotiable KPI:

- connected calls in the rolling last 7 days
- queried live from SQLite
- compared against the prior 7-day window for fast context

That gives Dana the answer she already asks her ops lead every Monday without making her dig through tables.

### 2. Show week-over-week quality, not just volume

Connected volume alone can be misleading, so the dashboard also shows:

- current rolling 7-day connect rate
- week-over-week change in connect rate
- best-performing team this week

This helps answer Dana's actual question: are agents getting better or worse, not just busier or quieter.

### 3. Make the coaching list explicit

The "Monday morning list" ranks agents by:

1. no activity in the last 7 days
2. then the largest connect-rate drop versus the agent's own prior week
3. then whether the agent is lagging the current team baseline

That ranking is implemented once in `src/lib/reporting.ts` and reused by the dashboard snapshot builder. I added a comment there because this is the most subjective product choice in the project.

### 4. Keep machine-readable reporting close to the UI

The API returns the same live numbers the page uses. The routes are intentionally thin and all set `Cache-Control: no-store` so downstream consumers always get a fresh view.

## Notes on the data model

- All queries flow through `src/lib/db.ts`, per the assessment requirement.
- Time windows are based on rolling timestamps for the 7-day KPI endpoints.
- Daily series in the digest and scorecard are zero-filled so consumers always receive complete windows even when a day has no activity.
- Team names are decoded from URL params and malformed input returns `400`.

## File guide

- `src/app/page.tsx`
  Dashboard UI and layout.
- `src/lib/db.ts`
  Database access and report assembly.
- `src/lib/reporting.ts`
  Pure metric helpers and ranking logic.
- `src/lib/http.ts`
  Shared `no-store` response helpers.
- `src/app/api/**/route.ts`
  Thin API wrappers over the shared reporting layer.
- `src/lib/db.test.ts`
  Focused tests for the reporting calculations.

## Local development

```bash
pnpm install
pnpm seed
pnpm dev
```

The database is local SQLite in `data.db`, seeded by `scripts/seed.ts`.

## Verification

These checks pass:

```bash
pnpm test
pnpm build
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint src --ext .ts,.tsx
```

## If I had more time

- Add API route integration tests around status codes and response shapes.
- Add small sparkline-style visuals per team for faster scanning on mobile.
- Add lightweight filtering or drill-down from the dashboard into a selected team or rep.
