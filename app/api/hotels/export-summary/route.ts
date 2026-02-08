import * as XLSX from "xlsx";
import { Platform } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { computeHotelScore } from "@/lib/scoring";

export const runtime = "nodejs";

type ExportBody = {
  hotelIds?: string[];
  format?: "csv" | "xlsx";
};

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

  const lines = [headers.map((header) => escapeCell(header)).join(",")];
  for (const row of rows) {
    lines.push(headers.map((header) => escapeCell(row[header])).join(","));
  }

  return lines.join("\n");
}

function numOrBlank(value: number | null | undefined, digits = 2) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "";
  }
  return Number(value.toFixed(digits));
}

function findBreakdown(
  breakdown: Array<{
    platform: Platform;
    rating010: number | null;
    reviewCount: number;
  }>,
  platform: Platform,
) {
  const row = breakdown.find((item) => item.platform === platform);
  return {
    score010: row?.rating010 ?? null,
    reviewCount: row?.reviewCount ?? null,
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ExportBody;
    const format = body.format === "xlsx" ? "xlsx" : "csv";
    const hotelIds = Array.isArray(body.hotelIds)
      ? body.hotelIds.map((value) => String(value).trim()).filter((value) => value.length > 0)
      : [];

    if (hotelIds.length === 0) {
      return Response.json({ error: "Select at least one property to export." }, { status: 400 });
    }

    const hotels = await prisma.hotel.findMany({
      where: {
        id: {
          in: hotelIds,
        },
      },
      include: {
        listings: {
          include: {
            snapshots: {
              orderBy: {
                capturedAt: "desc",
              },
              take: 12,
            },
          },
        },
      },
    });

    if (hotels.length === 0) {
      return Response.json({ error: "No matching properties found for export." }, { status: 404 });
    }

    const orderMap = new Map(hotelIds.map((id, index) => [id, index]));
    hotels.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));

    const rows = hotels.map((hotel) => {
      const score = computeHotelScore(hotel.listings);
      const booking = findBreakdown(score.breakdown, "BOOKING");
      const tripadvisor = findBreakdown(score.breakdown, "TRIPADVISOR");
      const expedia = findBreakdown(score.breakdown, "EXPEDIA");
      const google = findBreakdown(score.breakdown, "GOOGLE_MAPS");
      const airbnb = findBreakdown(score.breakdown, "AIRBNB");

      return {
        Name: hotel.name,
        City: hotel.city,
        "Property Score (Weighted 0-10)": numOrBlank(score.score010, 3),
        "Booking Score (0-10)": numOrBlank(booking.score010),
        "Booking Review Count": booking.reviewCount ?? "",
        "TripAdvisor Score (0-10)": numOrBlank(tripadvisor.score010),
        "TripAdvisor Review Count": tripadvisor.reviewCount ?? "",
        "Expedia Score (0-10)": numOrBlank(expedia.score010),
        "Expedia Review Count": expedia.reviewCount ?? "",
        "Google Score (0-10)": numOrBlank(google.score010),
        "Google Review Count": google.reviewCount ?? "",
        "Airbnb Score (0-10)": numOrBlank(airbnb.score010),
        "Airbnb Review Count": airbnb.reviewCount ?? "",
      };
    });

    const timestamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "");
    const filenameBase = `properties-selected-summary-${timestamp}`;

    if (format === "csv") {
      const csv = toCsv(rows);
      return new Response(csv, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="${filenameBase}.csv"`,
        },
      });
    }

    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(workbook, worksheet, "Properties");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

    return new Response(buffer, {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${filenameBase}.xlsx"`,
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
