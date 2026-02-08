import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const jobId = searchParams.get("jobId")?.trim();

  if (!jobId) {
    return Response.json({ error: "jobId is required" }, { status: 400 });
  }

  const job = await prisma.queueJob.findUnique({
    where: { jobId },
    select: {
      jobId: true,
      type: true,
      status: true,
      errorCode: true,
      error: true,
      result: true,
      attempts: true,
      maxAttempts: true,
      nextRetryAt: true,
      startedAt: true,
      completedAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!job) {
    return Response.json({ error: "Job not found" }, { status: 404 });
  }

  return Response.json({
    ok: true,
    job,
  });
}
