import { resolveHotelPlatform } from "@/lib/listing-resolution";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { hotelId?: string };
    if (!body.hotelId) {
      return Response.json({ error: "hotelId is required" }, { status: 400 });
    }

    const result = await resolveHotelPlatform({
      hotelId: body.hotelId,
      platform: "TRIPADVISOR",
    });

    return Response.json({
      ok: true,
      listingId: result.listing.id,
      status: result.status,
      locked: result.locked,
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