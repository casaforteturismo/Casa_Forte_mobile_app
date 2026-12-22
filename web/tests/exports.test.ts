import { describe, expect, it } from "vitest";
import { csvCell } from "../src/features/office/exports";

describe("exportação CSV", () => {
  it("escapa separadores e aspas e impede fórmulas em campos de texto", () => {
    expect(csvCell('Cliente; "Família"')).toBe('"Cliente; ""Família"""');
    expect(csvCell(" =HYPERLINK(A1)")).toBe('"\' =HYPERLINK(A1)"');
    expect(csvCell("@SUM(A1)")).toBe('"\'@SUM(A1)"');
    expect(csvCell(-500)).toBe('"-500"');
  });
});
