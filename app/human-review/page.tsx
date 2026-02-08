import { prisma } from "@/lib/prisma";
import LockListingForm from "./LockListingForm";

export const dynamic = "force-dynamic";

export default async function HumanReviewPage() {
  const listings = await prisma.listing.findMany({
    where: {
      OR: [{ status: "NEEDS_HUMAN_REVIEW" }, { status: "SCRAPE_FAILED" }],
    },
    orderBy: {
      updatedAt: "desc",
    },
    include: {
      hotel: true,
      candidates: {
        orderBy: {
          rank: "asc",
        },
      },
    },
  });

  return (
    <section className="card">
      <h1>Human Review</h1>
      <p className="small">Listings requiring manual intervention: {listings.length}</p>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Property</th>
              <th>Platform</th>
              <th>Status</th>
              <th>Candidates</th>
              <th>Manual URL + Lock / Disregard</th>
            </tr>
          </thead>
          <tbody>
            {listings.map((listing) => (
              <tr key={listing.id}>
                <td>
                  <strong>{listing.hotel.name}</strong>
                  <div className="small">
                    {listing.hotel.city}
                    {listing.hotel.state ? `, ${listing.hotel.state}` : ""}
                  </div>
                </td>
                <td>{listing.platform}</td>
                <td>{listing.status}</td>
                <td>
                  {listing.candidates.length === 0 ? (
                    <span className="small">No candidates stored.</span>
                  ) : (
                    <div className="grid" style={{ gap: "0.4rem" }}>
                      {listing.candidates.map((candidate) => (
                        <div key={candidate.id}>
                          <div>
                            {candidate.rank}.{" "}
                            <a href={candidate.candidateUrl} target="_blank" rel="noreferrer">
                              {candidate.candidateUrl}
                            </a>
                          </div>
                          {candidate.evidenceText ? <div className="small">{candidate.evidenceText}</div> : null}
                        </div>
                      ))}
                    </div>
                  )}
                </td>
                <td style={{ minWidth: "280px" }}>
                  <LockListingForm listingId={listing.id} initialUrl={listing.listingUrl} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
