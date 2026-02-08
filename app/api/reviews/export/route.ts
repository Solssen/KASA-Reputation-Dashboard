import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { resolveStoredReviewText, resolveStoredReviewTitle } from "@/lib/review-text";

export const runtime = "nodejs";

function parseAudit(rawJson: unknown) {
  if (!rawJson || typeof rawJson !== "object" || Array.isArray(rawJson)) {
    return {
      goodPartCategory: null,
      goodPart: null,
      badPartCategory: null,
      badPart: null,
      summary: null,
      model: null,
    };
  }

  const audit = (rawJson as Record<string, unknown>)._aiAudit;
  if (!audit || typeof audit !== "object" || Array.isArray(audit)) {
    return {
      goodPartCategory: null,
      goodPart: null,
      badPartCategory: null,
      badPart: null,
      summary: null,
      model: null,
    };
  }

  const obj = audit as Record<string, unknown>;
  return {
    goodPartCategory: typeof obj.goodPartCategory === "string" ? obj.goodPartCategory : null,
    goodPart: typeof obj.goodPart === "string" ? obj.goodPart : null,
    badPartCategory: typeof obj.badPartCategory === "string" ? obj.badPartCategory : null,
    badPart: typeof obj.badPart === "string" ? obj.badPart : null,
    summary: typeof obj.summary === "string" ? obj.summary : null,
    model: typeof obj.model === "string" ? obj.model : null,
  };
}

function toCsv(rows: Record<string, unknown>[]) {
  if (rows.length === 0) {
    return "";
  }

  const headers = Object.keys(rows[0]);
  const escapeCell = (value: unknown) => {
    const text = value === null || value === undefined ? "" : String(value);
    if (/[",\n]/.test(text)) {
      return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
  };

  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((header) => escapeCell(row[header])).join(","));
  }

  return lines.join("\n");
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const listingId = searchParams.get("listingId")?.trim();
    const format = (searchParams.get("format")?.trim().toLowerCase() ?? "csv") as "csv" | "xlsx";

    if (!listingId) {
      return Response.json({ error: "listingId is required" }, { status: 400 });
    }

    if (format !== "csv" && format !== "xlsx") {
      return Response.json({ error: "format must be csv or xlsx" }, { status: 400 });
    }

    const listing = await prisma.listing.findUnique({
      where: { id: listingId },
      select: {
        id: true,
        platform: true,
        hotel: {
          select: {
            name: true,
            city: true,
          },
        },
      },
    });

    if (!listing) {
      return Response.json({ error: "Listing not found" }, { status: 404 });
    }

    const reviews = await prisma.review.findMany({
      where: { listingId },
      orderBy: [{ reviewDate: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        platformReviewId: true,
        dedupeKey: true,
        reviewDate: true,
        ratingRaw: true,
        ratingScale: true,
        language: true,
        text: true,
        rawJson: true,
        createdAt: true,
      },
    });

    const rows = reviews.map((review) => {
      const audit = parseAudit(review.rawJson);
      return {
        hotelName: listing.hotel.name,
        hotelCity: listing.hotel.city,
        platform: listing.platform,
        reviewId: review.id,
        platformReviewId: review.platformReviewId,
        dedupeKey: review.dedupeKey,
        reviewDate: review.reviewDate ? review.reviewDate.toISOString() : "",
        ratingRaw: review.ratingRaw ?? "",
        ratingScale: review.ratingScale ?? "",
        language: review.language ?? "",
        reviewTitle: resolveStoredReviewTitle(review.rawJson) ?? "",
        reviewText: resolveStoredReviewText(review.text, review.rawJson) ?? "",
        aiGoodPartCategory: audit.goodPartCategory ?? "",
        aiGoodPart: audit.goodPart ?? "",
        aiBadPartCategory: audit.badPartCategory ?? "",
        aiBadPart: audit.badPart ?? "",
        aiSummary: audit.summary ?? "",
        aiModel: audit.model ?? "",
        createdAt: review.createdAt.toISOString(),
      };
    });

    const safeBase = `${listing.hotel.name}-${listing.platform}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);

    if (format === "csv") {
      const csv = toCsv(rows);
      return new Response(csv, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="${safeBase}-reviews.csv"`,
        },
      });
    }

    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(workbook, worksheet, "Reviews");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

    return new Response(buffer, {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${safeBase}-reviews.xlsx"`,
      },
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
