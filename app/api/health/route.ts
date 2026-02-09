import { getReputationQueue } from "@/lib/queue";
import { getRedis } from "@/lib/redis";
import { prisma } from "@/lib/prisma";
import { WORKER_HEARTBEAT_KEY } from "@/lib/worker-heartbeat";

export const runtime = "nodejs";

function isTruthy(value: string | null) {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const deepCheck = isTruthy(url.searchParams.get("deep"));
  const now = new Date();
  let dbOk = false;
  let redisOk = false;
  let workerOk = false;
  let workerHeartbeat: Record<string, unknown> | null = null;
  let queueCounts: Awaited<ReturnType<ReturnType<typeof getReputationQueue>["getJobCounts"]>> | null = null;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  if (deepCheck) {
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

    queueCounts = redisOk
      ? await getReputationQueue().getJobCounts("waiting", "active", "delayed", "failed", "completed")
      : null;
  }

  const ok = deepCheck ? dbOk && redisOk && workerOk : dbOk;
  return Response.json(
    {
      ok,
      mode: deepCheck ? "deep" : "light",
      checkedAt: now.toISOString(),
      services: {
        database: dbOk ? "up" : "down",
        redis: deepCheck ? (redisOk ? "up" : "down") : "skipped",
        worker: deepCheck ? (workerOk ? "up" : "down") : "skipped",
      },
      workerHeartbeat: deepCheck ? workerHeartbeat : null,
      queueCounts,
    },
    {
      status: ok ? 200 : 503,
    },
  );
}
