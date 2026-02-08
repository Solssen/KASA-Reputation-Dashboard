import { prisma } from "@/lib/prisma";
import { requireCurrentUserId } from "@/lib/user-scope";
import LocalDateTime from "@/app/components/LocalDateTime";
import ThemeJobForm from "./ThemeJobForm";

export const dynamic = "force-dynamic";

export default async function ThemesPage() {
  const ownerUserId = await requireCurrentUserId();
  const [themeSummaries, hotels, groups] = await Promise.all([
    prisma.themeSummary.findMany({
      where: {
        OR: [
          { groupId: null },
          {
            group: {
              ownerUserId,
            },
          },
        ],
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 30,
      include: {
        hotel: true,
        group: true,
      },
    }),
    prisma.hotel.findMany({
      orderBy: [{ city: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        city: true,
      },
      take: 200,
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
      take: 200,
    }),
  ]);

  const defaultEnd = new Date();
  const defaultStart = new Date(defaultEnd.getTime() - 1000 * 60 * 60 * 24 * 90);

  return (
    <section className="grid">
      <article className="card">
        <h1>Themes</h1>
        <p className="small">
          Queue a theme job. It classifies sampled reviews row-by-row into good/bad categories, then builds a cached summary.
        </p>

        <details>
          <summary className="small">Reference IDs</summary>
          <div className="grid" style={{ marginTop: "0.5rem" }}>
            <div>
              <strong>Properties</strong>
              <div className="table-wrap" style={{ maxHeight: "180px" }}>
                <table>
                  <tbody>
                    {hotels.map((hotel) => (
                      <tr key={hotel.id}>
                        <td>{hotel.id}</td>
                        <td>
                          {hotel.name} ({hotel.city})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <strong>Groups</strong>
              <div className="table-wrap" style={{ maxHeight: "180px" }}>
                <table>
                  <tbody>
                    {groups.map((group) => (
                      <tr key={group.id}>
                        <td>{group.id}</td>
                        <td>{group.name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </details>

        <div style={{ marginTop: "0.8rem" }}>
          <ThemeJobForm
            hotels={hotels}
            groups={groups}
            defaultPlatform="ALL"
            defaultStart={defaultStart.toISOString().slice(0, 10)}
            defaultEnd={defaultEnd.toISOString().slice(0, 10)}
          />
        </div>
      </article>

      <article className="card">
        <h2>Cached Summaries</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Created</th>
                <th>Scope</th>
                <th>Platform</th>
                <th>Range</th>
                <th>Review Count</th>
                <th>Summary</th>
              </tr>
            </thead>
            <tbody>
              {themeSummaries.map((summary) => (
                <tr key={summary.id}>
                  <td>
                    <LocalDateTime iso={summary.createdAt.toISOString()} />
                  </td>
                  <td>
                    {summary.hotel ? `Property: ${summary.hotel.name}` : ""}
                    {summary.group ? `Group: ${summary.group.name}` : ""}
                  </td>
                  <td>{summary.platform ?? "ALL"}</td>
                  <td>
                    {summary.rangeStart.toISOString().slice(0, 10)} to {summary.rangeEnd.toISOString().slice(0, 10)}
                  </td>
                  <td>
                    {summary.reviewCount} (sample {summary.sampleSize})
                  </td>
                  <td>
                    <pre>{summary.summaryText}</pre>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
