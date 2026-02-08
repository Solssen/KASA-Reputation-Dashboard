import { JobsOptions, Queue } from "bullmq";
import { Platform, Prisma } from "@prisma/client";
import { getRedis } from "@/lib/redis";
import { prisma } from "@/lib/prisma";
import { logInfo } from "@/lib/logger";

export const QUEUE_NAME = "reputation";

export const JOB_TYPES = {
  RESOLVE_PLATFORM: "RESOLVE_PLATFORM",
  SCRAPE_REVIEWS: "SCRAPE_REVIEWS",
  THEME_SUMMARY: "THEME_SUMMARY",
} as const;

export type JobType = (typeof JOB_TYPES)[keyof typeof JOB_TYPES];

export type ResolvePlatformJobPayload = {
  hotelId: string;
  platform: Platform;
};

export type ScrapeReviewsJobPayload = {
  listingId: string;
};

export type ThemeSummaryJobPayload = {
  hotelId?: string;
  groupId?: string;
  platform?: Platform;
  rangeStart: string;
  rangeEnd: string;
};

export type ReputationJobPayloadMap = {
  RESOLVE_PLATFORM: ResolvePlatformJobPayload;
  SCRAPE_REVIEWS: ScrapeReviewsJobPayload;
  THEME_SUMMARY: ThemeSummaryJobPayload;
};

const DEFAULT_JOB_OPTIONS_BY_TYPE: Record<JobType, JobsOptions> = {
  RESOLVE_PLATFORM: {
    attempts: 2,
    backoff: { type: "exponential", delay: 3_000 },
  },
  SCRAPE_REVIEWS: {
    attempts: 3,
    backoff: { type: "exponential", delay: 5_000 },
  },
  THEME_SUMMARY: {
    attempts: 2,
    backoff: { type: "exponential", delay: 2_000 },
  },
};

const globalForQueue = globalThis as unknown as {
  reputationQueue?: Queue;
};

export function getReputationQueue() {
  if (globalForQueue.reputationQueue) {
    return globalForQueue.reputationQueue;
  }

  const queue = new Queue(QUEUE_NAME, {
    connection: getRedis(),
    defaultJobOptions: {
      attempts: 1,
      removeOnComplete: 200,
      removeOnFail: 400,
    },
  });

  if (process.env.NODE_ENV !== "production") {
    globalForQueue.reputationQueue = queue;
  }

  return queue;
}

export async function enqueueReputationJob<T extends JobType>(params: {
  type: T;
  payload: ReputationJobPayloadMap[T];
  options?: JobsOptions;
}) {
  const queue = getReputationQueue();
  const defaultOptions = DEFAULT_JOB_OPTIONS_BY_TYPE[params.type];
  const mergedOptions: JobsOptions = {
    ...defaultOptions,
    ...params.options,
    backoff: params.options?.backoff ?? defaultOptions.backoff,
  };

  const job = await queue.add(params.type, params.payload, mergedOptions);
  const jobId = job.id ?? `${params.type}-${Date.now()}`;
  const maxAttempts = Number(mergedOptions.attempts ?? 1);

  await prisma.queueJob.upsert({
    where: { jobId },
    update: {
      status: "queued",
      payload: params.payload as Prisma.InputJsonValue,
      type: params.type,
      error: null,
      errorCode: null,
      maxAttempts,
      attempts: 0,
      nextRetryAt: null,
    },
    create: {
      jobId,
      type: params.type,
      status: "queued",
      payload: params.payload as Prisma.InputJsonValue,
      maxAttempts,
      attempts: 0,
    },
  });

  logInfo({
    event: "job.queued",
    jobId,
    type: params.type,
    maxAttempts,
  });

  return job;
}
