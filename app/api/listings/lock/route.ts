import { prisma } from "@/lib/prisma";
import { normalizeAnyUrl } from "@/lib/platform-url";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { listingId?: string; listingUrl?: string | null };
    if (!body.listingId) {
      return Response.json({ error: "listingId is required" }, { status: 400 });
    }

    const listing = await prisma.listing.update({
      where: { id: body.listingId },
      data: {
        listingUrl: normalizeAnyUrl(body.listingUrl) ?? null,
        locked: true,
        status: "LOCKED",
        confidence: 1,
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
