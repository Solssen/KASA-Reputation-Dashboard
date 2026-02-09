# Reputation Dashboard

Production-ready Next.js dashboard for monitoring hotel reputation across major channels.

Supported channels:
- Google Maps
- Booking.com
- TripAdvisor
- Expedia / Hotels.com
- Airbnb

## Overview

This app lets you:
- Import hotels from CSV/XLSX.
- Resolve listing URLs per platform.
- Scrape review data in background jobs.
- Compute normalized and weighted scores (0-10).
- Review historical score trends over time.
- Run AI theme analysis on scraped reviews.
- Manually intervene when automation fails.
- Export summary and raw review datasets.

## Stack

- Next.js 16 (App Router, TypeScript)
- Prisma 7 + `prisma.config.ts` + Postgres adapter (`pg`, `@prisma/adapter-pg`)
- PostgreSQL (Neon/Supabase/local)
- Redis + BullMQ + ioredis
- OpenAI Responses API
- Apify Actors for scraping
- Clerk (optional, for auth)

## Key Features

### `/import`
- Upload CSV/XLSX hotel lists.
- Case-insensitive header mapping: `name`, `city`, optional `state`, `website`.
- Handles messy XLSX with header row not at first line.
- Upserts hotels using normalized `(name, city)`.

### `/hotels`
- Master operations table for all hotels.
- Per-platform score shown in normalized 0-10 basis.
- Weighted hotel score (0-10).
- Status and health badges (`LIVE`, `STALE`, `LOCKED`, `DISREGARDED`, etc.).
- Bulk actions:
  - Resolve selected/all
  - Assign selected to group
  - Create group
  - Export selected summary CSV/XLSX
- Per listing actions:
  - Scrape reviews
  - Export reviews CSV/XLSX
  - Queue review analysis
  - View analysis popup
- Job logs with retry.
- Auto-refresh while jobs are running.
- Sorting options:
  - Name (alphabetical)
  - City (alphabetical)
  - Hotel weighted score
  - Booking / TripAdvisor / Expedia / Google / Airbnb score

### `/history`
- Property-level score trend graphs with dropdown selection.
- Six charts:
  - Weighted
  - Booking
  - TripAdvisor
  - Expedia
  - Google
  - Airbnb
- X-axis: snapshot/resolve date.
- Y-axis: score (0-10).

### `/human-review`
- Queue of records needing manual intervention.
- Lock a listing URL to prevent overwrite.
- Disregard a listing when no valid URL exists.

### `/groups`
- Create named groups.
- Assign hotels to groups.
- Group weighted score calculation.
- Group visibility is scoped to account owner.

### `/time-machine`
- Date-range score analysis based on stored review rows.
- Filter by hotel or group and platform.

### `/themes`
- Queue AI theme summary jobs.
- Uses row-level classification + summarized output.
- Caches summaries.

### `/reviews`
- Inspect raw scraped rows.
- View extracted title/text and per-row AI audit fields.

### `/ops`
- Health and queue/job observability.

## Scoring Model

### Normalization
- `normalized010 = (avgRatingRaw / ratingScale) * 10`
- clamped to `[0, 10]`

### Hotel weighted score
- For each platform, use latest preferred snapshot:
  - `VERIFIED_FROM_REVIEWS` first
  - fallback `PROVISIONAL_SEARCH`
- Weight = `reviewCount`
- Formula:
  - `sum(platformScore010 * platformReviewCount) / sum(platformReviewCount)`

### Group weighted score
- Weight each hotel by its total review count used in hotel weighting.
- Formula:
  - `sum(hotelScore010 * hotelTotalReviewCount) / sum(hotelTotalReviewCount)`

## Scraping Architecture

### Apify actors
- Google Maps: `compass/google-maps-reviews-scraper`
- Booking: `voyager/booking-reviews-scraper`
- TripAdvisor: `maxcopell/tripadvisor-reviews`
- Expedia/Hotels.com: `memo23/expedia-scraper`
- Airbnb: `tri_angle/airbnb-reviews-scraper`

### Reliability controls
- Platform URL validation before scrape.
- Actor input adaptation by platform.
- Poll actor runs until terminal state.
- Dataset pagination (fetches all pages).
- Retry/backoff by job type.
- Failure taxonomy persisted.
- Scrape run metadata persisted (`ScrapeRun`).

## Authentication + Multi-user

Auth is optional and powered by Clerk.

Supported auth methods:
- Email/password (generic ID/password)
- Google OAuth

When Clerk keys are configured:
- App/API routes are protected.
- Public routes: `/sign-in`, `/sign-up`, `/api/health`.
- Groups are tenant-scoped by `ownerUserId`.
- Users can only see/edit their own groups.

When Clerk keys are not configured:
- App runs in local fallback mode.
- Group ownership defaults to `local-dev-user`.

Migration note:
- Existing legacy groups are backfilled to `ownerUserId = local-dev-user` by migration.

## Environment Variables

Copy `.env.example` to `.env.local`.

Required:
- `DATABASE_URL`
- `OPENAI_API_KEY`
- `APIFY_TOKEN`
- `REDIS_URL`
- `GOOGLE_MAPS_API_KEY`

Optional:
- `GOOGLE_PLACES_API_KEY` (alias for Google key)
- `NEXT_PUBLIC_APP_NAME`
- `OPENAI_MODEL_RESOLVE`
- `OPENAI_MODEL_THEME`
- `OPENAI_MODEL_REVIEW_CLASSIFIER`
- `WORKER_HEARTBEAT_INTERVAL_MS` (default `60000`)
- `WORKER_HEARTBEAT_TTL_SECONDS` (default `180`)
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`

Notes:
- `.env*` files are gitignored.
- `.env.local` overrides OS-level env values in this app.

## Local Setup

1. Install dependencies
```bash
npm install
```

2. Run DB migrations
```bash
npx prisma migrate dev
```

3. Generate Prisma client
```bash
npm run prisma:generate
```

4. Start web app
```bash
npm run dev
```

5. Start worker in a second terminal
```bash
npm run worker
```

## Scripts

- `npm run dev` -> Next dev server (`next dev --webpack`)
- `npm run worker` -> BullMQ worker process
- `npm run build` -> production build
- `npm run start` -> run built app
- `npm run lint` -> ESLint
- `npm test` -> Vitest
- `npm run test:e2e` -> Playwright
- `npm run db:studio` -> Prisma Studio
- `npm run prisma:generate` -> Prisma client generation

## API Surface

### Import + export
- `POST /api/hotels/import`
- `POST /api/hotels/export-summary`
- `GET /api/reviews/export`

### Listing resolution
- `POST /api/listings/resolve-booking`
- `POST /api/listings/resolve-tripadvisor`
- `POST /api/listings/resolve-expedia`
- `POST /api/listings/resolve-airbnb`
- `POST /api/listings/resolve-google`
- `POST /api/listings/resolve-all`

### Jobs
- `POST /api/jobs/resolve-platform`
- `POST /api/jobs/scrape-reviews`
- `GET /api/jobs/status`
- `POST /api/jobs/retry`
- `GET /api/jobs/metrics`

### Groups + assignment
- `POST /api/groups`
- `POST /api/groups/[groupId]/hotels`
- `POST /api/hotels/bulk-assign-group`
- `POST /api/hotels/bulk-resolve`

### Human review + themes
- `POST /api/listings/lock`
- `POST /api/listings/disregard`
- `POST /api/themes/analyze-listing`
- `POST /api/themes/summarize`

### Health
- `GET /api/health`
  - Default: lightweight DB check (Redis/worker/queue skipped)
  - Deep check: `GET /api/health?deep=1` (includes Redis, worker heartbeat, queue counts)

## Data Model Highlights

- `Hotel` stores canonical hotel identity and metadata.
- `Group` includes `ownerUserId` for multi-user scoping.
- `GroupHotel` maps hotels to groups.
- `Listing` tracks per-platform URL, status, lock state, and errors.
- `ListingCandidate` stores resolution candidates + evidence.
- `Review` stores scraped review rows with dedupe key.
- `ListingSnapshot` stores historical score/count snapshots.
- `ThemeSummary` caches AI summaries by scope/date/platform.
- `QueueJob` tracks background job state and retries.
- `ScrapeRun` stores actor run diagnostics.

## User Workflow

1. Import hotels in `/import`.
2. Resolve listings in `/hotels` (single or bulk).
3. Scrape reviews per listing.
4. Review coverage and statuses in `/hotels`.
5. Use `/human-review` for lock/disregard decisions.
6. Build groups in `/groups`.
7. Explore trends in `/history` and `/time-machine`.
8. Run AI analysis in `/themes` and inspect rows in `/reviews`.
9. Monitor health and queue behavior in `/ops`.

## Troubleshooting

### `column does not exist`
- Run:
```bash
npx prisma migrate dev
```

### Worker not starting (`package.json` not found)
- Run commands from repo root:
```bash
cd reputation-dashboard
npm run worker
```

### OpenAI key mismatch
- Ensure key is in `.env.local`.
- Restart both app and worker.

### Apify invalid URL (`startUrls` error)
- Listing URL is malformed or wrong domain for that platform.
- Fix it in `/human-review` and lock if needed.

### Low scraped coverage vs headline count
- Re-run scrape after latest updates (run polling + pagination + improved inputs).
- Check Job Logs and `ScrapeRun` metadata for errors.

### Theme summary says no review text
- Ensure reviews exist for selected scope/date/platform.
- Re-run scrape then re-run theme job.

### Playwright browser missing
- Install once:
```bash
npx playwright install chromium
```

## QA Checklist

1. `npm run lint`
2. `npx tsc --noEmit`
3. `npm run build`
4. `npm test`
5. `npm run test:e2e`
6. `GET /api/health` returns 200 or 503 with service details
7. Verify `/hotels`:
   - platform scores shown as `/10`
   - weighted score visible
   - badges and job logs working
   - sorting and export working
8. Verify `/history` graphs for at least one hotel

## Screenshot Guide

For demos/case-study submission, capture:
- `/import` successful import summary
- `/hotels` with platform scores + weighted score + job logs
- `/history` six charts for one selected hotel
- `/groups` with grouped hotels and group score
- `/themes` cached summary result

