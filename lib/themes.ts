import crypto from "node:crypto";
import { Prisma, Platform } from "@prisma/client";
import { logWarn } from "@/lib/logger";
import { classifyReviewRow, summarizeThemes } from "@/lib/openai";
import { prisma } from "@/lib/prisma";
import { resolveStoredReviewText } from "@/lib/review-text";

type ThemeSummaryInput = {
  hotelId?: string;
  groupId?: string;
  platform?: Platform;
  rangeStart: Date;
  rangeEnd: Date;
};

function buildCacheKey(input: ThemeSummaryInput) {
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        hotelId: input.hotelId ?? null,
        groupId: input.groupId ?? null,
        platform: input.platform ?? null,
        rangeStart: input.rangeStart.toISOString(),
        rangeEnd: input.rangeEnd.toISOString(),
      }),
    )
    .digest("hex");
}

async function fetchReviewRows(input: ThemeSummaryInput) {
  const where: Prisma.ReviewWhereInput = {
    OR: [
      {
        reviewDate: {
          gte: input.rangeStart,
          lte: input.rangeEnd,
        },
      },
      {
        reviewDate: null,
        createdAt: {
          gte: input.rangeStart,
          lte: input.rangeEnd,
        },
      },
    ],
    listing: {
      ...(input.hotelId ? { hotelId: input.hotelId } : {}),
      ...(input.groupId
        ? {
            hotel: {
              groupLinks: {
                some: {
                  groupId: input.groupId,
                },
              },
            },
          }
        : {}),
      ...(input.platform ? { platform: input.platform } : {}),
    },
  };

  const reviews = await prisma.review.findMany({
    where,
    select: {
      id: true,
      text: true,
      reviewDate: true,
      createdAt: true,
      ratingRaw: true,
      ratingScale: true,
      language: true,
      rawJson: true,
    },
    orderBy: {
      reviewDate: "desc",
    },
    take: 500,
  });

  return reviews.filter((item) => Boolean(resolveStoredReviewText(item.text, item.rawJson)));
}

type ReviewClassificationItem = {
  reviewId: string;
  goodPartCategory: string | null;
  goodPart: string | null;
  badPartCategory: string | null;
  badPart: string | null;
  summary: string;
};

function summarizeCategoryCounts(items: Array<string | null>) {
  return Object.entries(
    items.reduce((acc, item) => {
      if (!item) return acc;
      acc[item] = (acc[item] ?? 0) + 1;
      return acc;
    }, {} as Record<string, number>),
  ).sort((a, b) => b[1] - a[1]);
}

async function classifyReviewsRowByRow(
  rows: Array<{
    id: string;
    text: string | null;
    ratingRaw: number | null;
    ratingScale: number | null;
    language: string | null;
    rawJson: Prisma.JsonValue | null;
  }>,
) {
  const output: ReviewClassificationItem[] = [];

  for (const row of rows) {
    const text = resolveStoredReviewText(row.text, row.rawJson);
    if (!text) {
      continue;
    }

    const existingRaw = row.rawJson && typeof row.rawJson === "object" && !Array.isArray(row.rawJson) ? row.rawJson : {};
    const existingAudit = (existingRaw as Record<string, unknown>)._aiAudit;
    const existingAuditObj =
      existingAudit && typeof existingAudit === "object" && !Array.isArray(existingAudit)
        ? (existingAudit as Record<string, unknown>)
        : null;

    const hasCachedClassification =
      typeof existingAuditObj?.summary === "string" &&
      ("goodPart" in (existingAuditObj ?? {}) || "badPart" in (existingAuditObj ?? {}));

    let classified:
      | {
          good_part_category: string | null;
          good_part: string | null;
          bad_part_category: string | null;
          bad_part: string | null;
          summary: string;
        }
      | null = null;

    if (hasCachedClassification) {
      classified = {
        good_part_category:
          typeof existingAuditObj?.goodPartCategory === "string"
            ? existingAuditObj.goodPartCategory
            : null,
        good_part: typeof existingAuditObj?.goodPart === "string" ? existingAuditObj.goodPart : null,
        bad_part_category:
          typeof existingAuditObj?.badPartCategory === "string"
            ? existingAuditObj.badPartCategory
            : null,
        bad_part: typeof existingAuditObj?.badPart === "string" ? existingAuditObj.badPart : null,
        summary: String(existingAuditObj?.summary ?? "Review processed"),
      };
    } else {
      try {
        classified = await classifyReviewRow({
          reviewText: text,
          ratingRaw: row.ratingRaw,
          ratingScale: row.ratingScale,
          language: row.language,
        });
      } catch (error) {
        logWarn({
          event: "theme.row_classification_failed",
          reviewId: row.id,
          message: error instanceof Error ? error.message : "Unknown classification error",
        });
        classified = {
          good_part_category: null,
          good_part: null,
          bad_part_category: null,
          bad_part: null,
          summary: "Unclassified",
        };
      }
    }

    output.push({
      reviewId: row.id,
      goodPartCategory: classified.good_part_category,
      goodPart: classified.good_part,
      badPartCategory: classified.bad_part_category,
      badPart: classified.bad_part,
      summary: classified.summary,
    });

    if (!hasCachedClassification) {
      await prisma.review.update({
        where: { id: row.id },
        data: {
          rawJson: {
            ...(existingRaw as Record<string, unknown>),
            _aiAudit: {
              goodPartCategory: classified.good_part_category,
              goodPart: classified.good_part,
              badPartCategory: classified.bad_part_category,
              badPart: classified.bad_part,
              summary: classified.summary,
              classifiedAt: new Date().toISOString(),
              model: process.env.OPENAI_MODEL_REVIEW_CLASSIFIER ?? "gpt-4o-mini",
            },
          } as Prisma.InputJsonValue,
        },
      });
    }
  }

  return output;
}

export async function generateThemeSummary(input: ThemeSummaryInput) {
  const cacheKey = buildCacheKey(input);

  const existing = await prisma.themeSummary.findUnique({
    where: { cacheKey },
  });

  if (existing && existing.reviewCount > 0) {
    return existing;
  }

  const reviewRows = await fetchReviewRows(input);
  const reviewTexts = reviewRows
    .map((item) => resolveStoredReviewText(item.text, item.rawJson))
    .filter((text): text is string => Boolean(text && text.trim().length > 0));

  if (reviewTexts.length === 0) {
    if (existing) {
      return prisma.themeSummary.update({
        where: { id: existing.id },
        data: {
          summaryText: "No review text found in this date range.",
          reviewCount: 0,
          sampleSize: 0,
        },
      });
    }

    return prisma.themeSummary.create({
      data: {
        cacheKey,
        hotelId: input.hotelId,
        groupId: input.groupId,
        platform: input.platform,
        rangeStart: input.rangeStart,
        rangeEnd: input.rangeEnd,
        summaryText: "No review text found in this date range.",
        reviewCount: 0,
        sampleSize: 0,
      },
    });
  }

  const sampledRows = reviewRows.slice(0, 120);
  const sampled = sampledRows
    .map((item) => resolveStoredReviewText(item.text, item.rawJson))
    .filter((text): text is string => Boolean(text && text.trim().length > 0));

  const rowClassifications = await classifyReviewsRowByRow(reviewRows);
  const topGoodCategories = summarizeCategoryCounts(rowClassifications.map((item) => item.goodPartCategory)).slice(0, 6);
  const topBadCategories = summarizeCategoryCounts(rowClassifications.map((item) => item.badPartCategory)).slice(0, 6);
  const goodExamples = rowClassifications.filter((item) => item.goodPart).slice(0, 8);
  const badExamples = rowClassifications.filter((item) => item.badPart).slice(0, 8);

  const summary = await summarizeThemes({
    reviewTexts: sampled,
    platformLabel: input.platform ?? "ALL",
    rangeLabel: `${input.rangeStart.toISOString().slice(0, 10)} to ${input.rangeEnd.toISOString().slice(0, 10)}`,
  });

  const summaryText = [
    summary.summary,
    "",
    "Row-by-row classification model:",
    `- ${process.env.OPENAI_MODEL_REVIEW_CLASSIFIER ?? "gpt-4o-mini"}`,
    "",
    "Top good categories (review row classification):",
    ...topGoodCategories.map(([category, count]) => `- ${category}: ${count}`),
    "",
    "Top bad categories (review row classification):",
    ...topBadCategories.map(([category, count]) => `- ${category}: ${count}`),
    "",
    "Good examples:",
    ...goodExamples.map((item) => `- [${item.goodPartCategory ?? "General"}] ${item.goodPart}`),
    "",
    "Bad examples:",
    ...badExamples.map((item) => `- [${item.badPartCategory ?? "General"}] ${item.badPart}`),
    "",
    "Positive themes:",
    ...summary.positive.map((item) => `- ${item}`),
    "",
    "Negative themes:",
    ...summary.negative.map((item) => `- ${item}`),
    "",
    "Action items:",
    ...summary.action_items.map((item) => `- ${item}`),
  ].join("\n");

  if (existing) {
    return prisma.themeSummary.update({
      where: { id: existing.id },
      data: {
        summaryText,
        reviewCount: reviewTexts.length,
        sampleSize: rowClassifications.length,
      },
    });
  }

  return prisma.themeSummary.create({
    data: {
      cacheKey,
      hotelId: input.hotelId,
      groupId: input.groupId,
      platform: input.platform,
      rangeStart: input.rangeStart,
      rangeEnd: input.rangeEnd,
      summaryText,
      reviewCount: reviewTexts.length,
      sampleSize: rowClassifications.length,
    },
  });
}
