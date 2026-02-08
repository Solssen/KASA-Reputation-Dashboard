import IORedis from "ioredis";
import { getEnv } from "@/lib/env";

const globalForRedis = globalThis as unknown as {
  redis?: IORedis;
};

export function getRedis() {
  if (globalForRedis.redis) {
    return globalForRedis.redis;
  }

  const env = getEnv();
  const redis = new IORedis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
  });

  if (process.env.NODE_ENV !== "production") {
    globalForRedis.redis = redis;
  }

  return redis;
}