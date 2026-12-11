import { describe, expect, it } from "vitest";
import {
  columnName,
  crc32,
  sheetNames,
  storedZip,
  xlsxWorkbook,
} from "../../../src/common/page/xlsx";
import { exportContent } from "../../../src/common/page/export-page";

// These protect the parts a spreadsheet program checks strictly: the zip's
// checksums and offsets, the A1 column letters and the sheet name rules.
describe("xlsx writer", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("names columns A to Z, then AA", () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual([
      "A",
      "Z",
      "AA",
      "AB",
      "ZZ",
      "AAA",
    ]);
  });

  it("makes sheet names valid and unique", () => {
    expect(sheetNames(["a/b", "A B", "x".repeat(40), ""])).toEqual([
      "a b",
      "A B (2)",
      "x".repeat(31),
      "Sheet 4",
    ]);
  });

  it("writes a zip whose directory points at every entry", () => {
    const zip = storedZip([
      { name: "a.txt", data: new TextEncoder().encode("hello") },
      { name: "b/c.txt", data: new TextEncoder().encode("") },
    ]);
    const view = new DataView(zip.buffer);
    const end = zip.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    const dirAt = view.getUint32(end + 16, true);
    expect(view.getUint32(dirAt, true)).toBe(0x02014b50);
    expect(view.getUint32(view.getUint32(dirAt + 42, true), true)).toBe(
      0x04034b50
    );
  });

  it("keeps codes with a leading zero as text and writes numbers as numbers", () => {
    const text = new TextDecoder().decode(
      xlsxWorkbook([
        {
          name: "T",
          columns: ["code", "n"],
          rows: [
            ["007", "42"],
            ["a<b", "1.5"],
          ],
        },
      ])
    );
    expect(text).toContain('t="inlineStr"><is><t xml:space="preserve">007</t>');
    expect(text).toContain("<v>42</v>");
    expect(text).toContain("<v>1.5</v>");
    expect(text).toContain("a&lt;b");
  });

  it("is offered by the page export with the table as tab-separated text", () => {
    const out = exportContent(
      {
        title: "Automations",
        url: "/config/automation",
        exportedAt: "2026-12-11T10:00:00+00:00",
        text: [],
        tables: [{ columns: ["Name"], rows: [["Morning"]] }],
      },
      "xlsx"
    );
    expect(out.extension).toBe("xlsx");
    expect(out.bytes?.length).toBeGreaterThan(500);
    expect(out.content).toContain("Morning");
  });
});
