import IORedis from "ioredis";

export const WORKER_HEARTBEAT_KEY = "reputation:worker:heartbeat";
const WORKER_HEARTBEAT_TTL_SECONDS = 90;

export async function writeWorkerHeartbeat(redis: IORedis, payload: { pid: number; version: string; status: string }) {
  const value = JSON.stringify({
    ...payload,
    updatedAt: new Date().toISOString(),
  });

  await redis.set(WORKER_HEARTBEAT_KEY, value, "EX", WORKER_HEARTBEAT_TTL_SECONDS);
}

