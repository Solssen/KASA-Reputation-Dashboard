import { describe, expect, it } from "vitest";
import { detectHeaderRow, parseRowsFromMatrix } from "@/lib/import-hotels";

describe("import hotel parsing", () => {
  it("detects headers after blank rows and parses required fields", () => {
    const matrix = [
      ["", "", "", ""],
      ["", "", "", ""],
      [" Hotel Name ", "CITY", "State", "Website"],
      ["The Whiteface Lodge Resort", "Lake Placid", "NY", "https://www.thewhitefacelodge.com"],
      ["Cadillac Hotel & Beach Club, Autograph Collection", "Miami Beach", "FL", ""],
    ];

    const header = detectHeaderRow(matrix);
    expect(header?.rowIndex).toBe(2);

    const rows = parseRowsFromMatrix(matrix);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      name: "The Whiteface Lodge Resort",
      city: "Lake Placid",
      state: "NY",
    });
  });
});

