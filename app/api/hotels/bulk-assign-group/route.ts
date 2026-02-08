import { prisma } from "@/lib/prisma";
import { AuthRequiredError, requireCurrentUserId } from "@/lib/user-scope";

export async function POST(request: Request) {
  try {
    const ownerUserId = await requireCurrentUserId();
    const body = (await request.json()) as {
      groupId?: string;
      hotelIds?: string[];
    };

    const groupId = String(body.groupId ?? "").trim();
    const hotelIds = Array.isArray(body.hotelIds)
      ? body.hotelIds.map((value) => String(value).trim()).filter((value) => value.length > 0)
      : [];

    if (!groupId) {
      return Response.json({ error: "groupId is required" }, { status: 400 });
    }

    if (hotelIds.length === 0) {
      return Response.json({ error: "At least one property must be selected" }, { status: 400 });
    }

    const group = await prisma.group.findFirst({
      where: {
        id: groupId,
        ownerUserId,
      },
      select: { id: true },
    });

    if (!group) {
      return Response.json({ error: "Group not found for this account" }, { status: 404 });
    }

    const hotels = await prisma.hotel.findMany({
      where: {
        id: {
          in: hotelIds,
        },
      },
      select: { id: true },
    });

    const validHotelIds = hotels.map((hotel) => hotel.id);
    if (validHotelIds.length === 0) {
      return Response.json({ error: "No valid properties were provided" }, { status: 400 });
    }

    const result = await prisma.groupHotel.createMany({
      data: validHotelIds.map((hotelId) => ({
        groupId,
        hotelId,
      })),
      skipDuplicates: true,
    });

    return Response.json({
      ok: true,
      inserted: result.count,
      attempted: validHotelIds.length,
    });
  } catch (error) {
    if (error instanceof AuthRequiredError) {
      return Response.json({ error: "Authentication required" }, { status: 401 });
    }
    return Response.json(
      {
        error: error instanceof Error ? error.message : "Unexpected error",
      },
      { status: 500 },
    );
  }
}
