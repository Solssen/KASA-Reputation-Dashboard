import { Platform } from "@prisma/client";
import { enqueueReputationJob, JOB_TYPES } from "@/lib/queue";
import { prisma } from "@/lib/prisma";
import { AuthRequiredError, requireCurrentUserId } from "@/lib/user-scope";

function isPlatform(value: unknown): value is Platform {
  return value === "GOOGLE_MAPS" || value === "BOOKING" || value === "TRIPADVISOR" || value === "EXPEDIA" || value === "AIRBNB";
}

export async function POST(request: Request) {
  try {
    const ownerUserId = await requireCurrentUserId();
    const body = (await request.json()) as {
      hotelId?: string;
      groupId?: string;
      platform?: Platform | "ALL";
      rangeStart?: string;
      rangeEnd?: string;
    };

    if (!body.hotelId && !body.groupId) {
      return Response.json({ error: "hotelId or groupId is required" }, { status: 400 });
    }

    if (!body.rangeStart || !body.rangeEnd) {
      return Response.json({ error: "rangeStart and rangeEnd are required" }, { status: 400 });
    }

    if (body.groupId) {
      const group = await prisma.group.findFirst({
        where: {
          id: body.groupId,
          ownerUserId,
        },
        select: {
          id: true,
        },
      });

      if (!group) {
        return Response.json({ error: "Group not found for this account" }, { status: 404 });
      }
    }

    const platform = isPlatform(body.platform) ? body.platform : undefined;

    const job = await enqueueReputationJob({
      type: JOB_TYPES.THEME_SUMMARY,
      payload: {
        hotelId: body.hotelId,
        groupId: body.groupId,
        platform,
        rangeStart: body.rangeStart,
        rangeEnd: body.rangeEnd,
      },
    });

    return Response.json({
      ok: true,
      jobId: job.id,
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
