import { Platform } from "@prisma/client";
import { enqueueReputationJob, JOB_TYPES } from "@/lib/queue";
import { prisma } from "@/lib/prisma";

const PLATFORMS: Platform[] = ["BOOKING", "TRIPADVISOR", "EXPEDIA", "AIRBNB", "GOOGLE_MAPS"];

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      scope?: "all" | "selected";
      hotelIds?: string[];
    };

    const scope = body.scope === "all" ? "all" : "selected";
    let hotelIds: string[] = [];

    if (scope === "all") {
      const hotels = await prisma.hotel.findMany({
        select: { id: true },
        orderBy: [{ city: "asc" }, { name: "asc" }],
      });
      hotelIds = hotels.map((hotel) => hotel.id);
    } else {
      hotelIds = Array.isArray(body.hotelIds)
        ? body.hotelIds.map((value) => String(value).trim()).filter((value) => value.length > 0)
        : [];
    }

    if (hotelIds.length === 0) {
      return Response.json({ error: "No properties selected for resolve." }, { status: 400 });
    }

    const existing = await prisma.hotel.findMany({
      where: {
        id: {
          in: hotelIds,
        },
      },
      select: { id: true },
    });
    const existingSet = new Set(existing.map((hotel) => hotel.id));
    hotelIds = hotelIds.filter((id) => existingSet.has(id));

    if (hotelIds.length === 0) {
      return Response.json({ error: "Selected properties were not found." }, { status: 404 });
    }

    let queuedJobs = 0;
    for (const hotelId of hotelIds) {
      for (const platform of PLATFORMS) {
        await enqueueReputationJob({
          type: JOB_TYPES.RESOLVE_PLATFORM,
          payload: {
            hotelId,
            platform,
          },
        });
        queuedJobs += 1;
      }
    }

    return Response.json({
      ok: true,
      queuedHotels: hotelIds.length,
      queuedJobs,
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
