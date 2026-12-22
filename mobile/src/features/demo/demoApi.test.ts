import axios from "axios";
import { describe, expect, it } from "vitest";
import { createDemoPdf, demoApiAdapter } from "./demoApi";

const client = axios.create({ adapter: demoApiAdapter });

describe("demonstration builds", () => {
  it("lists fictitious trips and keeps documents associated with their own trip", async () => {
    const trips = (await client.get("/trips")).data.data.trips;
    expect(trips).toHaveLength(3);
    expect(trips.every((trip: { clientId: string }) => trip.clientId === "demo-client")).toBe(true);
    expect((await client.get("/trips/demo-lisboa/documents")).data.data.documents).toHaveLength(2);
    expect((await client.get("/trips/demo-gramado/documents")).data.data.documents).toEqual([]);
  });

  it("updates the checklist in memory without changing another trip", async () => {
    const before = (await client.get("/trips/demo-lisboa/experience")).data.data;
    const items = before.checklist.items.map((item: { key: string; done: boolean }) => ({ ...item, done: true }));
    await client.post("/trips/demo-lisboa/checklist", { items });
    const after = (await client.get("/trips/demo-lisboa/experience")).data.data;
    expect(after.checklist.items.every((item: { done: boolean }) => item.done)).toBe(true);
    expect(before.checklist.items.some((item: { done: boolean }) => !item.done)).toBe(true);
    const other = (await client.get("/trips/demo-gramado/experience")).data.data;
    expect(other.checklist.items.some((item: { done: boolean }) => !item.done)).toBe(true);
  });

  it("records a simulated survey response for the completed trip", async () => {
    await client.post("/trips/demo-paris/survey/demo-survey", { score: 9, comment: "Teste" });
    expect((await client.get("/trips/demo-paris/experience")).data.data.surveys[0].responded).toBe(true);
  });

  it("rejects unsupported actions and external URLs instead of forwarding requests", async () => {
    await expect(client.post("/users", { email: "test@example.invalid" })).rejects.toMatchObject({ response: { status: 404 } });
    await expect(client.get("https://example.invalid/real-api")).rejects.toMatchObject({ response: { status: 404 } });
    await expect(client.get("/trips/unknown/experience")).rejects.toMatchObject({ response: { status: 404 } });
  });

  it("creates an ASCII PDF with valid object offsets and an explicit demonstration label", () => {
    const pdf = createDemoPdf("TESTE-voucher-hotel.pdf");
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("Sem validade para embarque ou hospedagem");
    expect([...pdf].every((character) => character.charCodeAt(0) < 128)).toBe(true);
    const xref = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    expect(pdf.slice(xref, xref + 4)).toBe("xref");
    const offsets = [...pdf.matchAll(/(\d{10}) 00000 n/g)].map((match) => Number(match[1]));
    offsets.forEach((offset, index) => expect(pdf.slice(offset)).toMatch(new RegExp(`^${index + 1} 0 obj`)));
    expect(offsets).toHaveLength(5);
  });
});
