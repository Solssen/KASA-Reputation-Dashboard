import { Platform } from "@prisma/client";
import { enqueueReputationJob, JOB_TYPES } from "@/lib/queue";
import { prisma } from "@/lib/prisma";

const PLATFORMS: Platform[] = ["BOOKING", "TRIPADVISOR", "EXPEDIA", "AIRBNB", "GOOGLE_MAPS"];

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { hotelId?: string };
    if (!body.hotelId) {
      return Response.json({ error: "hotelId is required" }, { status: 400 });
    }

    const hotel = await prisma.hotel.findUnique({
      where: { id: body.hotelId },
      select: { id: true },
    });

    if (!hotel) {
      return Response.json({ error: "Hotel not found" }, { status: 404 });
    }

    const jobs = await Promise.all(
      PLATFORMS.map((platform) =>
        enqueueReputationJob({
          type: JOB_TYPES.RESOLVE_PLATFORM,
          payload: {
            hotelId: body.hotelId as string,
            platform,
          },
        }),
      ),
    );

    return Response.json({
      ok: true,
      queued: jobs.length,
      jobIds: jobs.map((job) => job.id),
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
