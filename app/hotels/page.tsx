import { Platform } from "@prisma/client";
import LocalDateTime from "@/app/components/LocalDateTime";
import { formatRating, ratingTo010 } from "@/lib/normalize";
import { prisma } from "@/lib/prisma";
import { getReputationQueue } from "@/lib/queue";
import { computeHotelScore } from "@/lib/scoring";
import { requireCurrentUserId } from "@/lib/user-scope";
import AnalyzeReviewsButton from "./AnalyzeReviewsButton";
import AutoRefreshWhenJobsRunning from "./AutoRefreshWhenJobsRunning";
import BulkHotelActions from "./BulkHotelActions";
import ExportReviewsButton from "./ExportReviewsButton";
import ResolveAllButton from "./ResolveAllButton";
import ResolvePlatformButton from "./ResolvePlatformButton";
import RetryJobButton from "./RetryJobButton";
import ScrapeReviewsButton from "./ScrapeReviewsButton";
import ViewAnalysisButton from "./ViewAnalysisButton";

export const dynamic = "force-dynamic";

const STALE_DAYS = 14;
const PLATFORMS: Platform[] = ["BOOKING", "TRIPADVISOR", "EXPEDIA", "GOOGLE_MAPS", "AIRBNB"];
type HotelSortBy = "name" | "city" | "hotel_score" | "booking" | "tripadvisor" | "expedia" | "google" | "airbnb";
type SortDirection = "asc" | "desc";
type HotelsSearchParams = {
  sortBy?: string | string[];
  sortDir?: string | string[];
};

const SORT_OPTIONS: Array<{ value: HotelSortBy; label: string }> = [
  { value: "name", label: "Name (Alphabetical)" },
  { value: "city", label: "City (Alphabetical)" },
  { value: "hotel_score", label: "Property Score (Weighted)" },
  { value: "booking", label: "Booking" },
  { value: "tripadvisor", label: "TripAdvisor" },
  { value: "expedia", label: "Expedia" },
  { value: "google", label: "Google" },
  { value: "airbnb", label: "Airbnb" },
];

const PLATFORM_FOR_SORT: Record<Exclude<HotelSortBy, "name" | "city" | "hotel_score">, Platform> = {
  booking: "BOOKING",
  tripadvisor: "TRIPADVISOR",
  expedia: "EXPEDIA",
  google: "GOOGLE_MAPS",
  airbnb: "AIRBNB",
};

function platformLabel(platform: Platform) {
  if (platform === "GOOGLE_MAPS") return "Google";
  if (platform === "TRIPADVISOR") return "TripAdvisor";
  return platform;
}

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function parseSortBy(value: string | string[] | undefined): HotelSortBy {
  const normalized = firstParam(value);
  if (
    normalized === "name" ||
    normalized === "city" ||
    normalized === "hotel_score" ||
    normalized === "booking" ||
    normalized === "tripadvisor" ||
    normalized === "expedia" ||
    normalized === "google" ||
    normalized === "airbnb"
  ) {
    return normalized;
  }
  return "city";
}

function parseSortDirection(value: string | string[] | undefined, sortBy: HotelSortBy): SortDirection {
  const normalized = firstParam(value);
  if (normalized === "asc" || normalized === "desc") {
    return normalized;
  }

  return sortBy === "name" || sortBy === "city" ? "asc" : "desc";
}

function compareNullableNumber(a: number | null, b: number | null, direction: SortDirection) {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return direction === "asc" ? a - b : b - a;
}

function statusBadgeClass(status: string) {
  if (status === "RESOLVED" || status === "ACTIVE") return "badge badge-ok";
  if (status === "LOCKED" || status === "NEEDS_HUMAN_REVIEW") return "badge badge-warn";
  if (status === "SCRAPE_FAILED") return "badge badge-danger";
  return "badge";
}

function pickSnapshot(
  snapshots: {
    id: string;
    source: "PROVISIONAL_SEARCH" | "VERIFIED_FROM_REVIEWS";
    avgRatingRaw: number | null;
    ratingScale: number | null;
    reviewCount: number | null;
    capturedAt: Date;
  }[],
) {
  const verified = snapshots.find((snapshot) => snapshot.source === "VERIFIED_FROM_REVIEWS");
  return verified ?? snapshots[0] ?? null;
}

function isStale(date: Date | null | undefined) {
  if (!date) return false;
  return Date.now() - date.getTime() > STALE_DAYS * 24 * 60 * 60 * 1000;
}

function listingHealthBadge(params: {
  status: string;
  locked: boolean;
  listingUrl: string | null;
  snapshotCapturedAt: Date | null;
  lastResolvedAt: Date | null;
  lastScrapedAt: Date | null;
}) {
  if (params.locked && !params.listingUrl) {
    return { label: "DISREGARDED", className: "badge badge-danger" };
  }

  if (params.locked) {
    return { label: "LOCKED", className: "badge badge-warn" };
  }

  if (params.status === "NEEDS_HUMAN_REVIEW" || params.status === "SCRAPE_FAILED") {
    return { label: "NEEDS_HUMAN_REVIEW", className: "badge badge-warn" };
  }

  const freshestDate = params.lastScrapedAt ?? params.lastResolvedAt ?? params.snapshotCapturedAt;
  if (isStale(freshestDate)) {
    return { label: "STALE", className: "badge" };
  }

  if (params.status === "ACTIVE" || params.status === "RESOLVED") {
    return { label: "LIVE", className: "badge badge-ok" };
  }

  return { label: params.status, className: statusBadgeClass(params.status) };
}

export default async function HotelsPage({
  searchParams,
}: {
  searchParams: Promise<HotelsSearchParams>;
}) {
  const params = await searchParams;
  const sortBy = parseSortBy(params.sortBy);
  const sortDir = parseSortDirection(params.sortDir, sortBy);

  const ownerUserId = await requireCurrentUserId();
  const [hotels, jobs, statusCounts, queueCounts, groups] = await Promise.all([
    prisma.hotel.findMany({
      orderBy: [{ city: "asc" }, { name: "asc" }],
      include: {
        listings: {
          include: {
            snapshots: {
              orderBy: {
                capturedAt: "desc",
              },
              take: 12,
            },
            _count: {
              select: {
                reviews: true,
              },
            },
          },
        },
      },
    }),
    prisma.queueJob.findMany({
      orderBy: {
        createdAt: "desc",
      },
      take: 30,
    }),
    prisma.queueJob.groupBy({
      by: ["status"],
      _count: {
        _all: true,
      },
    }),
    getReputationQueue().getJobCounts("waiting", "active", "completed", "failed", "delayed"),
    prisma.group.findMany({
      where: {
        ownerUserId,
      },
      orderBy: {
        name: "asc",
      },
      select: {
        id: true,
        name: true,
      },
    }),
  ]);

  const hotelIds = hotels.map((hotel) => hotel.id);
  const themeSummaryRows = hotelIds.length
    ? await prisma.themeSummary.findMany({
        where: {
          hotelId: { in: hotelIds },
          groupId: null,
          platform: { not: null },
        },
        orderBy: {
          createdAt: "desc",
        },
        select: {
          hotelId: true,
          platform: true,
          summaryText: true,
          rangeStart: true,
          rangeEnd: true,
          createdAt: true,
        },
      })
    : [];

  const themeSummaryByHotelPlatform = new Map<
    string,
    {
      summaryText: string;
      rangeStart: Date;
      rangeEnd: Date;
      createdAt: Date;
    }
  >();
  for (const summary of themeSummaryRows) {
    if (!summary.hotelId || !summary.platform) {
      continue;
    }
    const key = `${summary.hotelId}:${summary.platform}`;
    if (!themeSummaryByHotelPlatform.has(key)) {
      themeSummaryByHotelPlatform.set(key, {
        summaryText: summary.summaryText,
        rangeStart: summary.rangeStart,
        rangeEnd: summary.rangeEnd,
        createdAt: summary.createdAt,
      });
    }
  }

  const counts = statusCounts.reduce(
    (acc, row) => {
      acc[row.status] = row._count._all;
      return acc;
    },
    {} as Record<string, number>,
  );

  const hasInFlightJobs =
    (queueCounts.waiting ?? 0) > 0 ||
    (queueCounts.active ?? 0) > 0 ||
    (queueCounts.delayed ?? 0) > 0 ||
    (counts.queued ?? 0) > 0 ||
    (counts.running ?? 0) > 0 ||
    (counts.retry_scheduled ?? 0) > 0;

  const hotelRows = hotels.map((hotel) => {
    const listingMap = new Map(hotel.listings.map((listing) => [listing.platform, listing]));
    const score = computeHotelScore(hotel.listings);
    const platformScores: Record<Platform, number | null> = {
      BOOKING: null,
      TRIPADVISOR: null,
      EXPEDIA: null,
      GOOGLE_MAPS: null,
      AIRBNB: null,
    };

    for (const platform of PLATFORMS) {
      const listing = listingMap.get(platform);
      if (!listing || (listing.locked && !listing.listingUrl)) {
        platformScores[platform] = null;
        continue;
      }

      const snapshot = pickSnapshot(listing.snapshots);
      platformScores[platform] = snapshot ? ratingTo010(snapshot.avgRatingRaw, snapshot.ratingScale) : null;
    }

    return {
      hotel,
      listingMap,
      score,
      platformScores,
    };
  });

  const sortedHotelRows = [...hotelRows].sort((a, b) => {
    if (sortBy === "name") {
      const nameCmp = a.hotel.name.localeCompare(b.hotel.name);
      if (nameCmp !== 0) {
        return sortDir === "asc" ? nameCmp : -nameCmp;
      }
      const cityCmp = a.hotel.city.localeCompare(b.hotel.city);
      return sortDir === "asc" ? cityCmp : -cityCmp;
    }

    if (sortBy === "city") {
      const cityCmp = a.hotel.city.localeCompare(b.hotel.city);
      if (cityCmp !== 0) {
        return sortDir === "asc" ? cityCmp : -cityCmp;
      }
      const nameCmp = a.hotel.name.localeCompare(b.hotel.name);
      return sortDir === "asc" ? nameCmp : -nameCmp;
    }

    if (sortBy === "hotel_score") {
      const scoreCmp = compareNullableNumber(a.score.score010, b.score.score010, sortDir);
      if (scoreCmp !== 0) return scoreCmp;
    } else {
      const platform = PLATFORM_FOR_SORT[sortBy];
      const scoreCmp = compareNullableNumber(a.platformScores[platform], b.platformScores[platform], sortDir);
      if (scoreCmp !== 0) return scoreCmp;
    }

    const cityCmp = a.hotel.city.localeCompare(b.hotel.city);
    if (cityCmp !== 0) return cityCmp;
    return a.hotel.name.localeCompare(b.hotel.name);
  });

  return (
    <section className="grid">
      <AutoRefreshWhenJobsRunning enabled={hasInFlightJobs} />
      <article className="card">
        <h1>Properties</h1>
        <p className="small">Imported properties: {hotels.length}</p>

        <div className="inline" style={{ gap: "0.35rem", flexWrap: "wrap", marginBottom: "0.75rem" }}>
          <span className="badge">waiting: {queueCounts.waiting ?? 0}</span>
          <span className="badge">active: {queueCounts.active ?? 0}</span>
          <span className="badge">delayed: {queueCounts.delayed ?? 0}</span>
          <span className="badge">queued: {counts.queued ?? 0}</span>
          <span className="badge">running: {counts.running ?? 0}</span>
          <span className="badge badge-ok">completed: {counts.completed ?? 0}</span>
          <span className="badge badge-warn">retry_scheduled: {counts.retry_scheduled ?? 0}</span>
          <span className="badge badge-danger">failed_terminal: {counts.failed_terminal ?? 0}</span>
        </div>

        <BulkHotelActions groups={groups} totalHotels={hotels.length} />

        <form method="GET" className="inline" style={{ gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.75rem" }}>
          <label className="small">Sort by</label>
          <select name="sortBy" defaultValue={sortBy} style={{ minWidth: "220px" }}>
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <label className="small">Direction</label>
          <select name="sortDir" defaultValue={sortDir} style={{ width: "120px" }}>
            <option value="desc">High to Low</option>
            <option value="asc">Low to High</option>
          </select>

          <button type="submit">Apply Sort</button>
        </form>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Select</th>
                <th>Name</th>
                <th>City</th>
                <th>Property Score (0-10, Weighted)</th>
                {PLATFORMS.map((platform) => (
                  <th key={platform}>{platformLabel(platform)}</th>
                ))}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sortedHotelRows.map(({ hotel, listingMap, score, platformScores }) => {

                return (
                  <tr key={hotel.id}>
                    <td>
                      <input
                        className="hotel-select-checkbox"
                        type="checkbox"
                        value={hotel.id}
                        aria-label={`Select ${hotel.name}`}
                        style={{ width: "1rem", height: "1rem" }}
                      />
                    </td>
                    <td>{hotel.name}</td>
                    <td>{hotel.city}</td>
                    <td>{score.score010 !== null ? formatRating(score.score010) : "-"}</td>

                    {PLATFORMS.map((platform) => {
                      const listing = listingMap.get(platform);
                      const snapshot = listing ? pickSnapshot(listing.snapshots) : null;
                      const themeSummary = themeSummaryByHotelPlatform.get(`${hotel.id}:${platform}`);
                      const normalized010 = platformScores[platform];
                      const listingReviewCount = listing?._count?.reviews ?? 0;
                      const headlineReviewCount = snapshot?.reviewCount ?? null;
                      const coveragePct =
                        headlineReviewCount && headlineReviewCount > 0
                          ? Number(((listingReviewCount / headlineReviewCount) * 100).toFixed(1))
                          : null;
                      const lowCoverage = coveragePct !== null && coveragePct < 50;

                      const health = listing
                        ? listingHealthBadge({
                            status: listing.status,
                            locked: listing.locked,
                            listingUrl: listing.listingUrl,
                            snapshotCapturedAt: snapshot?.capturedAt ?? null,
                            lastResolvedAt: listing.lastResolvedAt,
                            lastScrapedAt: listing.lastScrapedAt,
                          })
                        : { label: "PENDING", className: "badge" };

                      const isDisregarded = Boolean(listing?.locked && !listing.listingUrl);

                      return (
                        <td key={`${hotel.id}-${platform}`}>
                          <div>
                            {isDisregarded
                              ? "-"
                              : normalized010 !== null
                                ? `${formatRating(normalized010)}/10 | ${snapshot?.reviewCount ?? "?"}`
                                : "-"}
                          </div>

                          {listing?.listingUrl ? (
                            <div className="small" style={{ marginTop: "0.15rem" }}>
                              <a href={listing.listingUrl} target="_blank" rel="noreferrer">
                                Open Listing
                              </a>
                            </div>
                          ) : null}

                          <div style={{ marginTop: "0.25rem" }}>
                            <span className={health.className}>{health.label}</span>
                          </div>
                          {listing ? (
                            <div style={{ marginTop: "0.25rem" }}>
                              <span className={statusBadgeClass(listing.status)}>{listing.status}</span>
                            </div>
                          ) : null}

                          {listing?.lastResolvedAt ? (
                            <div className="small" style={{ marginTop: "0.25rem" }}>
                              Resolved: <LocalDateTime iso={listing.lastResolvedAt.toISOString()} />
                            </div>
                          ) : null}
                          {listing?.lastScrapedAt ? (
                            <div className="small">
                              Scraped: <LocalDateTime iso={listing.lastScrapedAt.toISOString()} />
                            </div>
                          ) : null}

                          {coveragePct !== null ? (
                            <div className="small" style={{ color: lowCoverage ? "#b25a00" : undefined }}>
                              Coverage: {listingReviewCount}/{headlineReviewCount} ({coveragePct}%)
                            </div>
                          ) : null}

                          {listing?.resolveErrorCode ? (
                            <div className="small" style={{ color: "#b42318" }}>
                              Resolve error: {listing.resolveErrorCode}
                            </div>
                          ) : null}
                          {listing?.scrapeErrorCode ? (
                            <div className="small" style={{ color: "#b42318" }}>
                              Scrape error: {listing.scrapeErrorCode}
                            </div>
                          ) : null}

                          {listing?.id && listing.listingUrl ? (
                            <div style={{ marginTop: "0.35rem" }}>
                              <ScrapeReviewsButton listingId={listing.id} />
                            </div>
                          ) : null}

                          {listing?.id && listingReviewCount > 0 ? (
                            <div style={{ marginTop: "0.35rem" }} className="grid">
                              <ExportReviewsButton listingId={listing.id} />
                              <AnalyzeReviewsButton listingId={listing.id} />
                              {themeSummary ? (
                                <ViewAnalysisButton
                                  hotelName={hotel.name}
                                  platformLabel={platformLabel(platform)}
                                  summaryText={themeSummary.summaryText}
                                  rangeLabel={`${themeSummary.rangeStart.toISOString().slice(0, 10)} to ${themeSummary.rangeEnd.toISOString().slice(0, 10)}`}
                                  createdAtIso={themeSummary.createdAt.toISOString()}
                                />
                              ) : null}
                              <a
                                className="small"
                                href={`/reviews?hotelId=${encodeURIComponent(hotel.id)}&platform=${encodeURIComponent(platform)}`}
                              >
                                View latest scraped rows
                              </a>
                            </div>
                          ) : null}
                        </td>
                      );
                    })}

                    <td>
                      <div className="actions">
                        <ResolveAllButton hotelId={hotel.id} />
                        <ResolvePlatformButton hotelId={hotel.id} platformLabel="Booking" platformValue="BOOKING" />
                        <ResolvePlatformButton hotelId={hotel.id} platformLabel="TripAdvisor" platformValue="TRIPADVISOR" />
                        <ResolvePlatformButton hotelId={hotel.id} platformLabel="Expedia" platformValue="EXPEDIA" />
                        <ResolvePlatformButton hotelId={hotel.id} platformLabel="Google" platformValue="GOOGLE_MAPS" />
                        <ResolvePlatformButton hotelId={hotel.id} platformLabel="Airbnb" platformValue="AIRBNB" />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </article>

      <article className="card">
        <details>
          <summary>
            <strong>Job Logs</strong> <span className="small">({jobs.length})</span>
          </summary>
          <div className="table-wrap" style={{ marginTop: "0.6rem" }}>
            <table>
              <thead>
                <tr>
                  <th>Created</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Attempts</th>
                  <th>Job ID</th>
                  <th>Error Code</th>
                  <th>Error</th>
                  <th>Next Retry</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td>
                      <LocalDateTime iso={job.createdAt.toISOString()} />
                    </td>
                    <td>{job.type}</td>
                    <td>{job.status}</td>
                    <td>
                      {job.attempts}/{job.maxAttempts}
                    </td>
                    <td>{job.jobId}</td>
                    <td>{job.errorCode ?? "-"}</td>
                    <td>{job.error ?? "-"}</td>
                    <td>{job.nextRetryAt ? <LocalDateTime iso={job.nextRetryAt.toISOString()} /> : "-"}</td>
                    <td>
                      {job.status === "failed_terminal" || job.status === "retry_scheduled" ? (
                        <RetryJobButton jobId={job.jobId} />
                      ) : (
                        "-"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </article>
    </section>
  );
}
