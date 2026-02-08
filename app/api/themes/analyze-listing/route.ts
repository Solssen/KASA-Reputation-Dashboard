import { Platform } from "@prisma/client";
import { enqueueReputationJob, JOB_TYPES } from "@/lib/queue";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { listingId?: string; daysBack?: number };
    if (!body.listingId) {
      return Response.json({ error: "listingId is required" }, { status: 400 });
    }

    const listing = await prisma.listing.findUnique({
      where: { id: body.listingId },
      select: {
        id: true,
        hotelId: true,
        platform: true,
        _count: {
          select: {
            reviews: true,
          },
        },
      },
    });

    if (!listing) {
      return Response.json({ error: "Listing not found" }, { status: 404 });
    }

    if (listing._count.reviews === 0) {
      return Response.json({ error: "No scraped reviews found for this listing yet" }, { status: 400 });
    }

    const now = new Date();
    const daysBack = Number.isFinite(body.daysBack) ? Math.max(1, Math.min(3650, Number(body.daysBack))) : 3650;
    const rangeStart = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000);

    const job = await enqueueReputationJob({
      type: JOB_TYPES.THEME_SUMMARY,
      payload: {
        hotelId: listing.hotelId,
        platform: listing.platform as Platform,
        rangeStart: rangeStart.toISOString(),
        rangeEnd: now.toISOString(),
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