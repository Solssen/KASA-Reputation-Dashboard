import { Platform } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatRating } from "@/lib/normalize";
import LocalDateTime from "@/app/components/LocalDateTime";
import { resolveStoredReviewText, resolveStoredReviewTitle } from "@/lib/review-text";

type SearchParams = {
  hotelId?: string;
  platform?: Platform | "ALL";
};

const PLATFORM_OPTIONS: Array<Platform | "ALL"> = ["ALL", "BOOKING", "TRIPADVISOR", "EXPEDIA", "GOOGLE_MAPS", "AIRBNB"];

function getAudit(rawJson: unknown) {
  if (!rawJson || typeof rawJson !== "object" || Array.isArray(rawJson)) {
    return null;
  }

  const audit = (rawJson as Record<string, unknown>)._aiAudit;
  if (!audit || typeof audit !== "object" || Array.isArray(audit)) {
    return null;
  }

  const object = audit as Record<string, unknown>;
  return {
    goodPartCategory: typeof object.goodPartCategory === "string" ? object.goodPartCategory : null,
    goodPart: typeof object.goodPart === "string" ? object.goodPart : null,
    badPartCategory: typeof object.badPartCategory === "string" ? object.badPartCategory : null,
    badPart: typeof object.badPart === "string" ? object.badPart : null,
    summary: typeof object.summary === "string" ? object.summary : null,
    model: typeof object.model === "string" ? object.model : null,
  };
}

export const dynamic = "force-dynamic";

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const platform = params.platform && PLATFORM_OPTIONS.includes(params.platform) ? params.platform : "ALL";

  const [hotels, reviews] = await Promise.all([
    prisma.hotel.findMany({
      orderBy: [{ city: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        city: true,
      },
      take: 500,
    }),
    prisma.review.findMany({
      where: {
        listing: {
          ...(params.hotelId ? { hotelId: params.hotelId } : {}),
          ...(platform !== "ALL" ? { platform } : {}),
        },
      },
      orderBy: [
        { reviewDate: "desc" },
        { createdAt: "desc" },
      ],
      take: 400,
      include: {
        listing: {
          include: {
            hotel: {
              select: {
                name: true,
                city: true,
              },
            },
          },
        },
      },
    }),
  ]);

  return (
    <section className="grid">
      <article className="card">
        <h1>Scraped Reviews</h1>
        <p className="small">This page shows stored review rows from scraping and per-row AI classifications when available.</p>

        <form method="GET" className="grid grid-2">
          <div>
            <label className="small">Property</label>
            <select name="hotelId" defaultValue={params.hotelId ?? ""}>
              <option value="">All properties</option>
              {hotels.map((hotel) => (
                <option key={hotel.id} value={hotel.id}>
                  {hotel.name} ({hotel.city})
                </option>
              ))}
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
            <button type="submit">Apply Filters</button>
          </div>
        </form>
      </article>

      <article className="card">
        <h2>Rows</h2>
        <p className="small">Showing {reviews.length} rows (latest first).</p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Property</th>
                <th>Platform</th>
                <th>Rating</th>
                <th>Review Title</th>
                <th>Review Text</th>
                <th>Good Part</th>
                <th>Bad Part</th>
                <th>AI Summary</th>
              </tr>
            </thead>
            <tbody>
              {reviews.map((review) => {
                const audit = getAudit(review.rawJson);
                const reviewText = resolveStoredReviewText(review.text, review.rawJson) ?? "-";
                const reviewTitle = resolveStoredReviewTitle(review.rawJson) ?? "-";
                return (
                  <tr key={review.id}>
                    <td>{review.reviewDate ? <LocalDateTime iso={review.reviewDate.toISOString()} /> : "-"}</td>
                    <td>
                      {review.listing.hotel.name}
                      <div className="small">{review.listing.hotel.city}</div>
                    </td>
                    <td>{review.listing.platform}</td>
                    <td>
                      {review.ratingRaw !== null && review.ratingScale
                        ? `${formatRating(review.ratingRaw)}/${review.ratingScale}`
                        : "-"}
                    </td>
                    <td>{reviewTitle}</td>
                    <td>{reviewText}</td>
                    <td>
                      {audit?.goodPart ? (
                        <>
                          <div>{audit.goodPart}</div>
                          <div className="small">{audit.goodPartCategory ?? "General"}</div>
                        </>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td>
                      {audit?.badPart ? (
                        <>
                          <div>{audit.badPart}</div>
                          <div className="small">{audit.badPartCategory ?? "General"}</div>
                        </>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td>
                      {audit?.summary ?? "-"}
                      {audit?.model ? <div className="small">{audit.model}</div> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
