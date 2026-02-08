import { enqueueReputationJob, JOB_TYPES } from "@/lib/queue";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { listingId?: string };
    if (!body.listingId) {
      return Response.json({ error: "listingId is required" }, { status: 400 });
    }

    const listing = await prisma.listing.findUnique({
      where: { id: body.listingId },
      select: {
        id: true,
        locked: true,
        listingUrl: true,
      },
    });

    if (!listing) {
      return Response.json({ error: "Listing not found" }, { status: 404 });
    }

    if (listing.locked && !listing.listingUrl) {
      return Response.json({ error: "Listing is disregarded/locked without URL" }, { status: 400 });
    }

    const job = await enqueueReputationJob({
      type: JOB_TYPES.SCRAPE_REVIEWS,
      payload: {
        listingId: body.listingId,
      },
    });

    return Response.json({
      ok: true,
      jobId: job.id,
    });
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? error.message : "Unexpected error",
      },
      { status: 500 },
    );
  }
}
