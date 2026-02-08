import { Platform } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatRating, ratingTo010 } from "@/lib/normalize";
import { requireCurrentUserId } from "@/lib/user-scope";

type SearchParams = {
  scope?: "hotel" | "group";
  hotelId?: string;
  groupId?: string;
  platform?: Platform | "ALL";
  start?: string;
  end?: string;
};

const PLATFORM_OPTIONS: Array<Platform | "ALL"> = ["ALL", "BOOKING", "TRIPADVISOR", "EXPEDIA", "AIRBNB", "GOOGLE_MAPS"];

function parseDate(value: string | undefined, fallback: Date) {
  if (!value) {
    return fallback;
  }

  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

export const dynamic = "force-dynamic";

export default async function TimeMachinePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const ownerUserId = await requireCurrentUserId();

  const [hotels, groups] = await Promise.all([
    prisma.hotel.findMany({
      orderBy: [{ city: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        city: true,
      },
    }),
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

  const endDate = parseDate(params.end, new Date());
  const startDate = parseDate(
    params.start,
    new Date(endDate.getTime() - 1000 * 60 * 60 * 24 * 90),
  );

  const platform = params.platform && PLATFORM_OPTIONS.includes(params.platform) ? params.platform : "ALL";
  const scope = params.scope === "group" ? "group" : "hotel";
  const allowedGroupIds = new Set(groups.map((group) => group.id));
  const selectedGroupId = params.groupId && allowedGroupIds.has(params.groupId) ? params.groupId : undefined;

  let reviewRows: Array<{ ratingRaw: number | null; ratingScale: number | null; listing: { platform: Platform } }> = [];

  if ((scope === "hotel" && params.hotelId) || (scope === "group" && selectedGroupId)) {
    reviewRows = await prisma.review.findMany({
      where: {
        reviewDate: {
          gte: startDate,
          lte: endDate,
        },
        listing: {
          ...(scope === "hotel" && params.hotelId ? { hotelId: params.hotelId } : {}),
          ...(scope === "group" && selectedGroupId
            ? {
                hotel: {
                  groupLinks: {
                    some: {
                      groupId: selectedGroupId,
                      group: {
                        ownerUserId,
                      },
                    },
                  },
                },
              }
            : {}),
          ...(platform !== "ALL" ? { platform } : {}),
        },
      },
      select: {
        ratingRaw: true,
        ratingScale: true,
        listing: {
          select: {
            platform: true,
          },
        },
      },
    });
  }

  const normalizedScores = reviewRows
    .map((row) => ({
      platform: row.listing.platform,
      score010: ratingTo010(row.ratingRaw, row.ratingScale),
    }))
    .filter((row): row is { platform: Platform; score010: number } => row.score010 !== null);

  const overallScore =
    normalizedScores.length > 0
      ? normalizedScores.reduce((sum, row) => sum + row.score010, 0) / normalizedScores.length
      : null;

  const byPlatform = Object.entries(
    normalizedScores.reduce((acc, row) => {
      acc[row.platform] = acc[row.platform] ?? [];
      acc[row.platform].push(row.score010);
      return acc;
    }, {} as Record<Platform, number[]>),
  )
    .map(([platformKey, values]) => ({
      platform: platformKey as Platform,
      avg: values.reduce((sum, value) => sum + value, 0) / values.length,
      count: values.length,
    }))
    .sort((a, b) => b.count - a.count);

  return (
    <section className="grid">
      <article className="card">
        <h1>Time Machine</h1>
        <p className="small">Date-range analysis from stored reviews (not snapshots).</p>

        <form method="GET" className="grid grid-2">
          <div>
            <label className="small">Scope</label>
            <select name="scope" defaultValue={scope}>
              <option value="hotel">Property</option>
              <option value="group">Group</option>
            </select>
          </div>

          <div>
            <label className="small">Platform</label>
            <select name="platform" defaultValue={platform}>
              {PLATFORM_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="small">Property</label>
            <select name="hotelId" defaultValue={params.hotelId ?? ""}>
              <option value="">Select property</option>
              {hotels.map((hotel) => (
                <option key={hotel.id} value={hotel.id}>
                  {hotel.name} ({hotel.city})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="small">Group</label>
            <select name="groupId" defaultValue={selectedGroupId ?? ""}>
              <option value="">Select group</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="small">Start Date</label>
            <input name="start" type="date" defaultValue={startDate.toISOString().slice(0, 10)} />
          </div>

          <div>
            <label className="small">End Date</label>
            <input name="end" type="date" defaultValue={endDate.toISOString().slice(0, 10)} />
          </div>

          <div>
            <button type="submit">Run Analysis</button>
          </div>
        </form>
      </article>

      <article className="card">
        <h2>Results</h2>
        <p>Overall score (0-10): {overallScore !== null ? formatRating(overallScore) : "-"}</p>
        <p className="small">Reviews used: {normalizedScores.length}</p>

        <div className="table-wrap" style={{ marginTop: "0.6rem" }}>
          <table>
            <thead>
              <tr>
                <th>Platform</th>
                <th>Average (0-10)</th>
                <th>Review Count</th>
              </tr>
            </thead>
            <tbody>
              {byPlatform.map((item) => (
                <tr key={item.platform}>
                  <td>{item.platform}</td>
                  <td>{formatRating(item.avg)}</td>
                  <td>{item.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
