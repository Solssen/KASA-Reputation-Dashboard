import { getReputationQueue } from "@/lib/queue";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const [statusCounts, last24hFailures, queueCounts] = await Promise.all([
      prisma.queueJob.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
      prisma.queueJob.count({
        where: {
          status: {
            in: ["failed_terminal", "retry_scheduled"],
          },
          createdAt: {
            gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
          },
        },
      }),
      getReputationQueue().getJobCounts("waiting", "active", "completed", "failed", "delayed"),
    ]);

    return Response.json({
      ok: true,
      statusCounts,
      queueCounts,
      last24hFailures,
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

