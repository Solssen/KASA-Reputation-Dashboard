import { Platform } from "@prisma/client";
import { enqueueReputationJob, JOB_TYPES } from "@/lib/queue";

function isPlatform(value: unknown): value is Platform {
  return value === "GOOGLE_MAPS" || value === "BOOKING" || value === "TRIPADVISOR" || value === "EXPEDIA" || value === "AIRBNB";
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { hotelId?: string; platform?: Platform };
    if (!body.hotelId) {
      return Response.json({ error: "hotelId is required" }, { status: 400 });
    }

    if (!isPlatform(body.platform)) {
      return Response.json({ error: "Valid platform is required" }, { status: 400 });
    }

    const job = await enqueueReputationJob({
      type: JOB_TYPES.RESOLVE_PLATFORM,
      payload: {
        hotelId: body.hotelId,
        platform: body.platform,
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

