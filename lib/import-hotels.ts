import Papa from "papaparse";
import * as XLSX from "xlsx";
import { getHeaderKey, isTruthyText, normalizeCity, normalizeHotelName, normalizeText } from "@/lib/normalize";

export type ParsedHotelRow = {
  name: string;
  city: string;
  state: string | null;
  website: string | null;
};

const NAME_HEADERS = ["name", "hotelname", "hotel", "property", "propertyname"];
const CITY_HEADERS = ["city", "town"];
const STATE_HEADERS = ["state", "province", "region"];
const WEBSITE_HEADERS = ["website", "url", "site", "web", "webpage", "homepage"];

function toMatrixFromCsv(text: string) {
  const parsed = Papa.parse<string[]>(text, {
    header: false,
    skipEmptyLines: false,
  });

  if (parsed.errors.length) {
    throw new Error(`CSV parse error: ${parsed.errors[0]?.message ?? "unknown"}`);
  }

  return (parsed.data as string[][]).map((row) => row.map((cell) => normalizeText(cell)));
}

function toMatrixFromXlsx(buffer: ArrayBuffer) {
  const workbook = XLSX.read(buffer, { type: "array", dense: true });
  const firstSheetName = workbook.SheetNames[0];

  if (!firstSheetName) {
    return [] as string[][];
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    blankrows: true,
    defval: "",
  });

  return rows.map((row) => row.map((cell) => normalizeText(cell)));
}

function findFirstIndex(values: string[], candidates: string[]) {
  return values.findIndex((value) => candidates.includes(getHeaderKey(value)));
}

export function detectHeaderRow(matrix: string[][]) {
  const maxRows = Math.min(matrix.length, 30);

  for (let rowIndex = 0; rowIndex < maxRows; rowIndex += 1) {
    const row = matrix[rowIndex] ?? [];
    const nameIndex = findFirstIndex(row, NAME_HEADERS);
    const cityIndex = findFirstIndex(row, CITY_HEADERS);

    if (nameIndex >= 0 && cityIndex >= 0) {
      return {
        rowIndex,
        indices: {
          name: nameIndex,
          city: cityIndex,
          state: findFirstIndex(row, STATE_HEADERS),
          website: findFirstIndex(row, WEBSITE_HEADERS),
        },
      };
    }
  }

  return null;
}

export function parseRowsFromMatrix(matrix: string[][]): ParsedHotelRow[] {
  const header = detectHeaderRow(matrix);
  if (!header) {
    throw new Error("Could not detect headers. Required columns: Name and City.");
  }

  const rows: ParsedHotelRow[] = [];

  for (let i = header.rowIndex + 1; i < matrix.length; i += 1) {
    const row = matrix[i] ?? [];

    const name = normalizeText(row[header.indices.name] ?? "");
    const city = normalizeText(row[header.indices.city] ?? "");
    const state = normalizeText(
      header.indices.state >= 0 ? row[header.indices.state] ?? "" : "",
    );
    const website = normalizeText(
      header.indices.website >= 0 ? row[header.indices.website] ?? "" : "",
    );

    const hasAnyData = row.some((cell) => isTruthyText(cell));
    if (!hasAnyData) {
      continue;
    }

    if (!name || !city) {
      continue;
    }

    rows.push({
      name,
      city,
      state: state || null,
      website: website || null,
    });
  }

  return rows;
}

export async function importHotelsFile(file: File) {
  const { prisma } = await import("@/lib/prisma");
  const filename = file.name.toLowerCase();

  let matrix: string[][] = [];
  if (filename.endsWith(".csv")) {
    matrix = toMatrixFromCsv(await file.text());
  } else if (filename.endsWith(".xlsx") || filename.endsWith(".xls")) {
    matrix = toMatrixFromXlsx(await file.arrayBuffer());
  } else {
    throw new Error("Only CSV/XLSX files are supported.");
  }

  const parsedRows = parseRowsFromMatrix(matrix);

  const dedupeMap = new Map<string, ParsedHotelRow>();
  for (const row of parsedRows) {
    const key = `${normalizeHotelName(row.name)}|${normalizeCity(row.city)}`;
    if (!key || key === "|") {
      continue;
    }
    dedupeMap.set(key, row);
  }

  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  for (const row of dedupeMap.values()) {
    const nameNormalized = normalizeHotelName(row.name);
    const cityNormalized = normalizeCity(row.city);

    if (!nameNormalized || !cityNormalized) {
      skipped += 1;
      continue;
    }

    const existing = await prisma.hotel.findUnique({
      where: {
        nameNormalized_cityNormalized: {
          nameNormalized,
          cityNormalized,
        },
      },
    });

    if (!existing) {
      await prisma.hotel.create({
        data: {
          name: row.name,
          city: row.city,
          state: row.state,
          website: row.website,
          nameNormalized,
          cityNormalized,
        },
      });
      inserted += 1;
      continue;
    }

    const shouldUpdate =
      existing.name !== row.name ||
      existing.city !== row.city ||
      (existing.state ?? null) !== row.state ||
      (existing.website ?? null) !== row.website;

    if (!shouldUpdate) {
      skipped += 1;
      continue;
    }

    await prisma.hotel.update({
      where: { id: existing.id },
      data: {
        name: row.name,
        city: row.city,
        state: row.state,
        website: row.website,
      },
    });

    updated += 1;
  }

  return {
    inserted,
    updated,
    skipped,
    totalParsed: parsedRows.length,
  };
}
