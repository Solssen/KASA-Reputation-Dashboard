import { enqueueReputationJob, JobType, JOB_TYPES } from "@/lib/queue";
import { prisma } from "@/lib/prisma";

function isJobType(value: string): value is JobType {
  return value === JOB_TYPES.RESOLVE_PLATFORM || value === JOB_TYPES.SCRAPE_REVIEWS || value === JOB_TYPES.THEME_SUMMARY;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { jobId?: string };
    if (!body.jobId) {
      return Response.json({ error: "jobId is required" }, { status: 400 });
    }

    const existing = await prisma.queueJob.findUnique({
      where: { jobId: body.jobId },
    });

    if (!existing) {
      return Response.json({ error: "Job not found" }, { status: 404 });
    }

    if (!isJobType(existing.type)) {
      return Response.json({ error: "Unsupported job type for retry" }, { status: 400 });
    }

    if (!existing.payload || typeof existing.payload !== "object" || Array.isArray(existing.payload)) {
      return Response.json({ error: "Original job payload is missing" }, { status: 400 });
    }

    const retryJob = await enqueueReputationJob({
      type: existing.type,
      payload: existing.payload as never,
    });

    await prisma.queueJob.update({
      where: { jobId: existing.jobId },
      data: {
        status: "retried",
        result: {
          retriedBy: retryJob.id,
          retriedAt: new Date().toISOString(),
        },
      },
    });

    return Response.json({
      ok: true,
      retriedJobId: retryJob.id,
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

