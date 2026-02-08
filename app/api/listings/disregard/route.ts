import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { listingId?: string };
    if (!body.listingId) {
      return Response.json({ error: "listingId is required" }, { status: 400 });
    }

    const listing = await prisma.listing.update({
      where: { id: body.listingId },
      data: {
        locked: true,
        status: "LOCKED",
        listingUrl: null,
        confidence: null,
        platformListingId: null,
        resolveErrorCode: null,
        resolveErrorText: null,
        scrapeErrorCode: null,
        scrapeErrorText: null,
        lastResolvedAt: new Date(),
      },
    });

    return Response.json({
      ok: true,
      listingId: listing.id,
      status: listing.status,
      locked: listing.locked,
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
