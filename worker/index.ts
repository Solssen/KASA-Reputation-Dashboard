import { Worker } from "bullmq";
import { Platform } from "@prisma/client";
import { AppFailure, toFailure } from "../lib/failure";
import { logError, logInfo, logWarn } from "../lib/logger";
import { JOB_TYPES, QUEUE_NAME, ReputationJobPayloadMap } from "../lib/queue";
import { getRedis } from "../lib/redis";
import { resolveHotelPlatform } from "../lib/listing-resolution";
import { prisma } from "../lib/prisma";
import { scrapeReviewsForListing } from "../lib/reviews";
import { generateThemeSummary } from "../lib/themes";
import { writeWorkerHeartbeat } from "../lib/worker-heartbeat";

type JobName = keyof ReputationJobPayloadMap;
const HEARTBEAT_INTERVAL_MS = (() => {
  const raw = process.env.WORKER_HEARTBEAT_INTERVAL_MS;
  const parsed = raw ? Number.parseInt(raw, 10) : 60_000;
  return Number.isFinite(parsed) && parsed >= 15_000 ? parsed : 60_000;
})();

function ensureJobId(jobId: string | undefined, fallback: string) {
  return jobId ?? fallback;
}

function computeNextRetryAt(params: { attempts: number; maxAttempts: number; baseDelayMs?: number }) {
  if (params.attempts >= params.maxAttempts) {
    return null;
  }

  const delay = (params.baseDelayMs ?? 2_000) * 2 ** Math.max(0, params.attempts - 1);
  return new Date(Date.now() + delay);
}

async function markJob(
  jobId: string,
  status: string,
  data?: {
    result?: unknown;
    error?: string | null;
    errorCode?: string | null;
    attempts?: number;
    maxAttempts?: number;
    nextRetryAt?: Date | null;
    completedAt?: Date | null;
    startedAt?: Date | null;
  },
) {
  await prisma.queueJob.upsert({
    where: { jobId },
    update: {
      status,
      result: data?.result as object | undefined,
      error: data?.error ?? null,
      errorCode: data?.errorCode ?? null,
      attempts: data?.attempts,
      maxAttempts: data?.maxAttempts,
      nextRetryAt: data?.nextRetryAt ?? null,
      startedAt: data?.startedAt ?? undefined,
      completedAt: data?.completedAt ?? undefined,
    },
    create: {
      jobId,
      type: "UNKNOWN",
      status,
      result: data?.result as object | undefined,
      error: data?.error ?? null,
      errorCode: data?.errorCode ?? null,
      attempts: data?.attempts ?? 0,
      maxAttempts: data?.maxAttempts ?? 1,
      nextRetryAt: data?.nextRetryAt ?? null,
      startedAt: data?.startedAt ?? null,
      completedAt: data?.completedAt ?? null,
    },
  });
}

const redis = getRedis();
const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    const jobId = ensureJobId(job.id, `${job.name}-${Date.now()}`);
    const maxAttempts = Number(job.opts.attempts ?? 1);
    const attemptNumber = (job.attemptsMade ?? 0) + 1;
    const startedAt = new Date();

    await prisma.queueJob.upsert({
      where: { jobId },
      update: {
        status: "running",
        attempts: attemptNumber,
        maxAttempts,
        startedAt,
        nextRetryAt: null,
      },
      create: {
        jobId,
        type: job.name,
        status: "running",
        attempts: attemptNumber,
        maxAttempts,
        payload: job.data as object,
        startedAt,
      },
    });

    logInfo({
      event: "job.started",
      jobId,
      type: job.name,
      attempt: attemptNumber,
      maxAttempts,
    });

    switch (job.name as JobName) {
      case JOB_TYPES.RESOLVE_PLATFORM: {
        const payload = job.data as ReputationJobPayloadMap["RESOLVE_PLATFORM"];
        if (!payload.hotelId || !payload.platform) {
          throw new AppFailure({
            message: "Invalid RESOLVE_PLATFORM payload",
            code: "UNKNOWN",
            retryable: false,
          });
        }

        const result = await resolveHotelPlatform({
          hotelId: payload.hotelId,
          platform: payload.platform as Platform,
        });

        await markJob(jobId, "completed", {
          result: { listingId: result.listing.id, status: result.status },
          attempts: attemptNumber,
          maxAttempts,
          completedAt: new Date(),
        });
        return result;
      }

      case JOB_TYPES.SCRAPE_REVIEWS: {
        const payload = job.data as ReputationJobPayloadMap["SCRAPE_REVIEWS"];
        if (!payload.listingId) {
          throw new AppFailure({
            message: "Invalid SCRAPE_REVIEWS payload",
            code: "UNKNOWN",
            retryable: false,
          });
        }

        const result = await scrapeReviewsForListing(payload.listingId);
        await markJob(jobId, "completed", {
          result,
          attempts: attemptNumber,
          maxAttempts,
          completedAt: new Date(),
        });
        return result;
      }

      case JOB_TYPES.THEME_SUMMARY: {
        const payload = job.data as ReputationJobPayloadMap["THEME_SUMMARY"];
        if ((!payload.hotelId && !payload.groupId) || !payload.rangeStart || !payload.rangeEnd) {
          throw new AppFailure({
            message: "Invalid THEME_SUMMARY payload",
            code: "UNKNOWN",
            retryable: false,
          });
        }

        const result = await generateThemeSummary({
          hotelId: payload.hotelId,
          groupId: payload.groupId,
          platform: payload.platform,
          rangeStart: new Date(payload.rangeStart),
          rangeEnd: new Date(payload.rangeEnd),
        });

        await markJob(jobId, "completed", {
          result: { themeSummaryId: result.id },
          attempts: attemptNumber,
          maxAttempts,
          completedAt: new Date(),
        });
        return result;
      }

      default:
        throw new AppFailure({
          message: `Unsupported job type: ${job.name}`,
          code: "UNKNOWN",
          retryable: false,
        });
    }
  },
  {
    connection: redis,
    concurrency: 3,
  },
);

worker.on("failed", async (job, err) => {
  const jobId = ensureJobId(job?.id, `failed-${Date.now()}`);
  const maxAttempts = Number(job?.opts.attempts ?? 1);
  const attempts = Number(job?.attemptsMade ?? 1);
  const failure = toFailure(err);
  const nextRetryAt = computeNextRetryAt({
    attempts,
    maxAttempts,
    baseDelayMs:
      typeof job?.opts.backoff === "object" && job?.opts.backoff && "delay" in job.opts.backoff
        ? Number(job.opts.backoff.delay ?? 2_000)
        : 2_000,
  });

  const terminal = attempts >= maxAttempts || !failure.retryable;

  await markJob(jobId, terminal ? "failed_terminal" : "retry_scheduled", {
    error: failure.message.slice(0, 1000),
    errorCode: failure.code,
    attempts,
    maxAttempts,
    nextRetryAt: terminal ? null : nextRetryAt,
    completedAt: terminal ? new Date() : null,
  });

  logWarn({
    event: "job.failed",
    jobId,
    type: job?.name ?? "UNKNOWN",
    attempts,
    maxAttempts,
    terminal,
    errorCode: failure.code,
    message: failure.message,
  });
});

worker.on("error", (err) => {
  logError({
    event: "worker.error",
    message: err.message,
  });
});

const heartbeatTimer = setInterval(() => {
  void writeWorkerHeartbeat(redis, {
    pid: process.pid,
    version: process.env.npm_package_version ?? "dev",
    status: "running",
  });
}, HEARTBEAT_INTERVAL_MS);

void writeWorkerHeartbeat(redis, {
  pid: process.pid,
  version: process.env.npm_package_version ?? "dev",
  status: "running",
});

process.on("SIGINT", () => clearInterval(heartbeatTimer));
process.on("SIGTERM", () => clearInterval(heartbeatTimer));

logInfo({
  event: "worker.started",
  queue: QUEUE_NAME,
  pid: process.pid,
});
