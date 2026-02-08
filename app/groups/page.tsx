import { prisma } from "@/lib/prisma";
import { computeGroupScore } from "@/lib/scoring";
import { formatRating } from "@/lib/normalize";
import { requireCurrentUserId } from "@/lib/user-scope";
import CreateGroupForm from "./CreateGroupForm";
import AssignHotelForm from "./AssignHotelForm";

export const dynamic = "force-dynamic";

export default async function GroupsPage() {
  const ownerUserId = await requireCurrentUserId();
  const [groups, hotels] = await Promise.all([
    prisma.group.findMany({
      where: {
        ownerUserId,
      },
      orderBy: {
        name: "asc",
      },
      include: {
        hotels: {
          include: {
            hotel: {
              include: {
                listings: {
                  include: {
                    snapshots: {
                      orderBy: {
                        capturedAt: "desc",
                      },
                      take: 6,
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.hotel.findMany({
      orderBy: [{ city: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        city: true,
      },
    }),
  ]);

  return (
    <section className="grid">
      <article className="card">
        <h1>Groups</h1>
        <CreateGroupForm />
      </article>

      {groups.map((group) => {
        const groupScore = computeGroupScore(group.hotels.map((link) => ({ listings: link.hotel.listings })));

        return (
          <article key={group.id} className="card">
            <h2>{group.name}</h2>
            <p className="small">
              Group score (0-10): <strong>{groupScore !== null ? formatRating(groupScore) : "-"}</strong>
            </p>
            <p className="small">Properties in group: {group.hotels.length}</p>

            <AssignHotelForm groupId={group.id} hotels={hotels} />

            <div className="table-wrap" style={{ marginTop: "0.75rem" }}>
              <table>
                <thead>
                  <tr>
                    <th>Property</th>
                    <th>City</th>
                    <th>Listings</th>
                  </tr>
                </thead>
                <tbody>
                  {group.hotels.map((link) => (
                    <tr key={link.id}>
                      <td>{link.hotel.name}</td>
                      <td>{link.hotel.city}</td>
                      <td>{link.hotel.listings.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        );
      })}

      {groups.length === 0 ? <article className="card">No groups yet.</article> : null}
    </section>
  );
}
