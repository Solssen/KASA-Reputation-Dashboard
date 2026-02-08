import { getReputationQueue } from "@/lib/queue";
import { getRedis } from "@/lib/redis";
import { prisma } from "@/lib/prisma";
import { WORKER_HEARTBEAT_KEY } from "@/lib/worker-heartbeat";

export const runtime = "nodejs";

export async function GET() {
  const now = new Date();
  let dbOk = false;
  let redisOk = false;
  let workerOk = false;
  let workerHeartbeat: Record<string, unknown> | null = null;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  try {
    const redis = getRedis();
    const [pong, heartbeat] = await Promise.all([redis.ping(), redis.get(WORKER_HEARTBEAT_KEY)]);
    redisOk = pong === "PONG";

    if (heartbeat) {
      try {
        workerHeartbeat = JSON.parse(heartbeat) as Record<string, unknown>;
      } catch {
        workerHeartbeat = {
          raw: heartbeat,
        };
      }
      workerOk = true;
    }
  } catch {
    redisOk = false;
  }

  const queueCounts = redisOk
    ? await getReputationQueue().getJobCounts("waiting", "active", "delayed", "failed", "completed")
    : null;

  const ok = dbOk && redisOk && workerOk;
  return Response.json(
    {
      ok,
      checkedAt: now.toISOString(),
      services: {
        database: dbOk ? "up" : "down",
        redis: redisOk ? "up" : "down",
        worker: workerOk ? "up" : "down",
      },
      workerHeartbeat,
      queueCounts,
    },
    {
      status: ok ? 200 : 503,
    },
  );
}

