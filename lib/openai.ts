import OpenAI from "openai";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { logWarn } from "@/lib/logger";

const env = getEnv();
const client = new OpenAI({ apiKey: env.OPENAI_API_KEY });

function extractJsonBlock(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) {
    return "";
  }

  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  return trimmed;
}

export async function runStrictJsonResponse<T extends z.ZodTypeAny>(params: {
  prompt: string;
  schema: T;
  allowedDomains?: string[];
  model?: string;
}) {
  const response = await client.responses.create({
    model: params.model ?? env.OPENAI_MODEL_RESOLVE ?? "gpt-5-mini",
    input: params.prompt,
    tools: params.allowedDomains?.length
      ? [
          {
            type: "web_search",
            filters: {
              allowed_domains: params.allowedDomains,
            },
          },
        ]
      : undefined,
  });

  const rawText = response.output_text ?? "";
  const jsonCandidate = extractJsonBlock(rawText);

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(jsonCandidate);
  } catch {
    throw new Error(`Model did not return valid JSON. Raw output: ${rawText}`);
  }

  return {
    parsed: params.schema.parse(parsedJson),
    rawText,
    responseId: response.id,
  };
}

export async function summarizeThemes(params: {
  reviewTexts: string[];
  platformLabel: string;
  rangeLabel: string;
}) {
  const sample = params.reviewTexts.slice(0, 120);

  const prompt = [
    "You are analyzing hotel reviews.",
    `Platform filter: ${params.platformLabel}`,
    `Date range: ${params.rangeLabel}`,
    "Produce concise JSON with major themes.",
    "Schema:",
    '{"summary":"string","positive":["string"],"negative":["string"],"action_items":["string"]}',
    "Rules:",
    "- summary must be 2-4 sentences",
    "- each list should have 3-6 bullets",
    "- ground claims only in supplied text",
    "Reviews:",
    sample.map((value, idx) => `${idx + 1}. ${value}`).join("\n"),
  ].join("\n");

  const schema = z.object({
    summary: z.string().min(1),
    positive: z.array(z.string().min(1)).min(1),
    negative: z.array(z.string().min(1)).min(1),
    action_items: z.array(z.string().min(1)).min(1),
  });

  const { parsed } = await runStrictJsonResponse({
    prompt,
    schema,
    model: env.OPENAI_MODEL_THEME ?? "gpt-5-mini",
  });

  return parsed;
}

const REVIEW_CATEGORY_VALUES = [
  "Staff & Service",
  "Cleanliness",
  "Maintenance & HVAC",
  "Access Tech (Keypads/App)",
  "Room Product",
  "Noise",
  "Location / Neighborhood",
  "Amenities",
  "Value / Price",
  "General",
] as const;

type ReviewCategory = (typeof REVIEW_CATEGORY_VALUES)[number];
const REVIEW_CATEGORY_PIPE = REVIEW_CATEGORY_VALUES.join("|");

const REVIEW_CATEGORY_BY_NORMALIZED: Record<string, ReviewCategory> = {
  "staff service": "Staff & Service",
  "service staff": "Staff & Service",
  staff: "Staff & Service",
  service: "Staff & Service",
  cleanliness: "Cleanliness",
  clean: "Cleanliness",
  "maintenance hvac": "Maintenance & HVAC",
  maintenance: "Maintenance & HVAC",
  hvac: "Maintenance & HVAC",
  "access tech keypads app": "Access Tech (Keypads/App)",
  "access tech": "Access Tech (Keypads/App)",
  keypads: "Access Tech (Keypads/App)",
  keypad: "Access Tech (Keypads/App)",
  app: "Access Tech (Keypads/App)",
  "room product": "Room Product",
  room: "Room Product",
  "room quality": "Room Product",
  noise: "Noise",
  "location neighborhood": "Location / Neighborhood",
  location: "Location / Neighborhood",
  neighborhood: "Location / Neighborhood",
  amenities: "Amenities",
  amenity: "Amenities",
  "value price": "Value / Price",
  value: "Value / Price",
  price: "Value / Price",
  pricing: "Value / Price",
  general: "General",
  other: "General",
};

function normalizeCategory(input: string | null | undefined): ReviewCategory | null {
  if (!input) {
    return null;
  }

  const normalized = input
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) {
    return null;
  }

  if (normalized in REVIEW_CATEGORY_BY_NORMALIZED) {
    return REVIEW_CATEGORY_BY_NORMALIZED[normalized];
  }

  for (const [key, category] of Object.entries(REVIEW_CATEGORY_BY_NORMALIZED)) {
    if (normalized.includes(key) || key.includes(normalized)) {
      return category;
    }
  }

  return "General";
}

const reviewClassificationRawSchema = z.object({
  good_part_category: z.string().trim().nullable().optional(),
  good_part: z.string().trim().nullable(),
  bad_part_category: z.string().trim().nullable().optional(),
  bad_part: z.string().trim().nullable(),
  summary: z.string().trim().min(1),
});

export type ReviewClassification = {
  good_part_category: ReviewCategory | null;
  good_part: string | null;
  bad_part_category: ReviewCategory | null;
  bad_part: string | null;
  summary: string;
};

export async function classifyReviewRow(params: {
  reviewText: string;
  ratingRaw?: number | null;
  ratingScale?: number | null;
  language?: string | null;
}) {
  const prompt = [
    "You are an operations analyst for hospitality reviews.",
    "Classify a single review row into good/bad parts.",
    "Return STRICT JSON only.",
    "Schema:",
    `{"good_part_category":"${REVIEW_CATEGORY_PIPE}|null","good_part":"string|null","bad_part_category":"${REVIEW_CATEGORY_PIPE}|null","bad_part":"string|null","summary":"string"}`,
    "Rules:",
    "- Use null for good_part or bad_part when absent in the text.",
    "- Keep good_part and bad_part concise (3-20 words).",
    "- summary should be max 8 words.",
    "- Do not invent details not present in review text.",
    `Rating raw: ${params.ratingRaw ?? "unknown"}`,
    `Rating scale: ${params.ratingScale ?? "unknown"}`,
    `Language: ${params.language ?? "unknown"}`,
    `Review text: ${params.reviewText.slice(0, 2500)}`,
  ].join("\n");

  try {
    const { parsed } = await runStrictJsonResponse({
      prompt,
      schema: reviewClassificationRawSchema,
      model: process.env.OPENAI_MODEL_REVIEW_CLASSIFIER ?? "gpt-4o-mini",
    });

    return {
      good_part_category: normalizeCategory(parsed.good_part_category),
      good_part: parsed.good_part,
      bad_part_category: normalizeCategory(parsed.bad_part_category),
      bad_part: parsed.bad_part,
      summary: parsed.summary,
    };
  } catch (error) {
    logWarn({
      event: "review.classification_fallback",
      message: error instanceof Error ? error.message : "Unknown classification error",
    });

    return {
      good_part_category: null,
      good_part: null,
      bad_part_category: null,
      bad_part: null,
      summary: "Unclassified",
    };
  }
}
