import { Platform, SnapshotSource } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ratingTo010 } from "@/lib/normalize";
import ScoreHistoryChart from "./ScoreHistoryChart";

export const dynamic = "force-dynamic";

type SearchParams = {
  hotelId?: string | string[];
};

type SnapshotPoint = {
  at: Date;
  score010: number;
  reviewCount: number;
  source: SnapshotSource;
};

const PLATFORM_ORDER: Platform[] = ["BOOKING", "TRIPADVISOR", "EXPEDIA", "GOOGLE_MAPS", "AIRBNB"];

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function platformLabel(platform: Platform) {
  if (platform === "GOOGLE_MAPS") return "Google";
  if (platform === "TRIPADVISOR") return "TripAdvisor";
  return platform;
}

function sourcePriority(source: SnapshotSource) {
  return source === "VERIFIED_FROM_REVIEWS" ? 2 : 1;
}

function dedupeAndSort(points: SnapshotPoint[]) {
  const byTs = new Map<number, SnapshotPoint>();
  for (const point of points) {
    const key = point.at.getTime();
    const existing = byTs.get(key);
    if (!existing) {
      byTs.set(key, point);
      continue;
    }

    const existingPriority = sourcePriority(existing.source);
    const nextPriority = sourcePriority(point.source);
    if (nextPriority > existingPriority) {
      byTs.set(key, point);
      continue;
    }

    if (nextPriority === existingPriority && point.reviewCount > existing.reviewCount) {
      byTs.set(key, point);
    }
  }

  return [...byTs.values()].sort((a, b) => a.at.getTime() - b.at.getTime());
}

function computeWeightedTimeline(seriesByPlatform: Record<Platform, SnapshotPoint[]>) {
  const allTs = new Set<number>();
  for (const platform of PLATFORM_ORDER) {
    for (const point of seriesByPlatform[platform]) {
      allTs.add(point.at.getTime());
    }
  }

  const orderedTs = [...allTs].sort((a, b) => a - b);
  if (orderedTs.length === 0) {
    return [] as Array<{ at: Date; score010: number }>;
  }

  const cursor: Record<Platform, number> = {
    BOOKING: -1,
    TRIPADVISOR: -1,
    EXPEDIA: -1,
    GOOGLE_MAPS: -1,
    AIRBNB: -1,
  };

  const latestPoint: Partial<Record<Platform, SnapshotPoint>> = {};
  const output: Array<{ at: Date; score010: number }> = [];

  for (const ts of orderedTs) {
    for (const platform of PLATFORM_ORDER) {
      const points = seriesByPlatform[platform];
      while (cursor[platform] + 1 < points.length && points[cursor[platform] + 1].at.getTime() <= ts) {
        cursor[platform] += 1;
        latestPoint[platform] = points[cursor[platform]];
      }
    }

    let weightedTotal = 0;
    let totalWeight = 0;
    for (const platform of PLATFORM_ORDER) {
      const point = latestPoint[platform];
      if (!point || point.reviewCount <= 0) {
        continue;
      }
      weightedTotal += point.score010 * point.reviewCount;
      totalWeight += point.reviewCount;
    }

    if (totalWeight > 0) {
      output.push({
        at: new Date(ts),
        score010: Number((weightedTotal / totalWeight).toFixed(4)),
      });
    }
  }

  return output;
}

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;

  const hotels = await prisma.hotel.findMany({
    orderBy: [{ name: "asc" }, { city: "asc" }],
    select: {
      id: true,
      name: true,
      city: true,
    },
    take: 1000,
  });

  const selectedParamHotelId = firstParam(params.hotelId);
  const selectedHotelId = hotels.some((hotel) => hotel.id === selectedParamHotelId)
    ? selectedParamHotelId
    : hotels[0]?.id;

  const selectedHotel = selectedHotelId
    ? await prisma.hotel.findUnique({
        where: {
          id: selectedHotelId,
        },
        select: {
          id: true,
          name: true,
          city: true,
          listings: {
            where: {
              platform: {
                in: PLATFORM_ORDER,
              },
            },
            select: {
              platform: true,
              snapshots: {
                orderBy: {
                  capturedAt: "asc",
                },
                select: {
                  capturedAt: true,
                  source: true,
                  avgRating010: true,
                  avgRatingRaw: true,
                  ratingScale: true,
                  reviewCount: true,
                },
              },
            },
          },
        },
      })
    : null;

  const emptySeries: Record<Platform, SnapshotPoint[]> = {
    BOOKING: [],
    TRIPADVISOR: [],
    EXPEDIA: [],
    GOOGLE_MAPS: [],
    AIRBNB: [],
  };

  const seriesByPlatform = selectedHotel
    ? selectedHotel.listings.reduce(
        (acc, listing) => {
          const points = listing.snapshots
            .map((snapshot) => {
              const score010 = snapshot.avgRating010 ?? ratingTo010(snapshot.avgRatingRaw, snapshot.ratingScale);
              if (score010 === null) return null;
              return {
                at: snapshot.capturedAt,
                score010,
                reviewCount: snapshot.reviewCount ?? 0,
                source: snapshot.source,
              };
            })
            .filter((point): point is SnapshotPoint => point !== null);

          acc[listing.platform] = dedupeAndSort(points);
          return acc;
        },
        { ...emptySeries },
      )
    : emptySeries;

  const weightedSeries = computeWeightedTimeline(seriesByPlatform);

  return (
    <section className="grid">
      <article className="card">
        <h1>History</h1>
        <p className="small">View resolved score trends over time by property and channel.</p>

        {hotels.length === 0 ? (
          <p className="small">No properties found. Import properties first.</p>
        ) : (
          <form method="GET" className="inline" style={{ gap: "0.5rem", flexWrap: "wrap", alignItems: "flex-end" }}>
            <div style={{ minWidth: "320px" }}>
              <label className="small">Property</label>
              <select name="hotelId" defaultValue={selectedHotelId}>
                {hotels.map((hotel) => (
                  <option key={hotel.id} value={hotel.id}>
                    {hotel.name} ({hotel.city})
                  </option>
                ))}
              </select>
            </div>
            <button type="submit">Show History</button>
          </form>
        )}
      </article>

      {selectedHotel ? (
        <article className="card">
          <h2>
            {selectedHotel.name} ({selectedHotel.city})
          </h2>
          <p className="small">Six graphs: weighted + Booking + TripAdvisor + Expedia + Google + Airbnb.</p>
        </article>
      ) : null}

      <div className="grid history-grid">
        <ScoreHistoryChart title="Weighted Score (0-10)" points={weightedSeries} />
        <ScoreHistoryChart
          title={`${platformLabel("BOOKING")} Score (0-10)`}
          points={seriesByPlatform.BOOKING.map((point) => ({ at: point.at, score010: point.score010 }))}
        />
        <ScoreHistoryChart
          title={`${platformLabel("TRIPADVISOR")} Score (0-10)`}
          points={seriesByPlatform.TRIPADVISOR.map((point) => ({ at: point.at, score010: point.score010 }))}
        />
        <ScoreHistoryChart
          title={`${platformLabel("EXPEDIA")} Score (0-10)`}
          points={seriesByPlatform.EXPEDIA.map((point) => ({ at: point.at, score010: point.score010 }))}
        />
        <ScoreHistoryChart
          title={`${platformLabel("GOOGLE_MAPS")} Score (0-10)`}
          points={seriesByPlatform.GOOGLE_MAPS.map((point) => ({ at: point.at, score010: point.score010 }))}
        />
        <ScoreHistoryChart
          title={`${platformLabel("AIRBNB")} Score (0-10)`}
          points={seriesByPlatform.AIRBNB.map((point) => ({ at: point.at, score010: point.score010 }))}
        />
      </div>
    </section>
  );
}
