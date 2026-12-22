import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ storage: new Map<string, string>(), files: new Set<string>(), download: vi.fn(), share: vi.fn().mockResolvedValue(undefined), createDownload: vi.fn().mockResolvedValue({ download: { url: "https://example.test/signed" } }) }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async (key: string) => mocks.storage.get(key) ?? null), setItem: vi.fn(async (key: string, value: string) => { mocks.storage.set(key, value); }), removeItem: vi.fn(async (key: string) => { mocks.storage.delete(key); }) } }));
vi.mock("expo-file-system/legacy", () => ({ documentDirectory: "file:///app/", makeDirectoryAsync: vi.fn().mockResolvedValue(undefined), downloadAsync: mocks.download, getInfoAsync: vi.fn(async (uri: string) => ({ exists: mocks.files.has(uri) })), deleteAsync: vi.fn(async (uri: string) => { mocks.files.delete(uri); }) }));
vi.mock("expo-sharing", () => ({ isAvailableAsync: vi.fn().mockResolvedValue(true), shareAsync: mocks.share }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("@config/env", () => ({ env: { apiBaseUrl: "https://api.example.test" } }));
vi.mock("@features/documents/documentsApi", () => ({ documentsApi: { createDownloadUrl: mocks.createDownload } }));
import { offlineTravel, permissionFailure } from "./offlineTravel";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Trip } from "./types";
import type { TravelerExperience } from "./officeContract";
import type { TravelDocument } from "@features/documents/types";

const trip = { tripId: "trip", title: "Viagem" } as Trip;
const document = { documentId: "doc", tripId: "trip", fileName: "Voucher.pdf", status: "AVAILABLE" } as TravelDocument;
const experience = { tripId: "trip" } as TravelerExperience;
beforeEach(() => { mocks.storage.clear(); mocks.files.clear(); mocks.download.mockReset().mockImplementation(async (_url: string, uri: string) => { mocks.files.add(uri); return { status: 200, uri }; }); mocks.share.mockClear(); });
describe("explicit offline travel storage", () => {
  it("preserves two trips saved concurrently for the same account", async () => {
    await Promise.all([offlineTravel.save("parallel", trip, [document], experience), offlineTravel.save("parallel", { ...trip, tripId: "second" }, [], { ...experience, tripId: "second" })]);
    expect((await offlineTravel.list("parallel")).map((item) => item.trip.tripId).sort()).toEqual(["second", "trip"]);
  });

  it("clears a save that was already writing when logout began", async () => {
    let release: (() => void) | undefined;
    vi.mocked(AsyncStorage.setItem).mockImplementationOnce(async (key, value) => { await new Promise<void>((resolve) => { release = resolve; }); mocks.storage.set(key, value); });
    const saving = offlineTravel.save("late-write", trip, [document], experience);
    await vi.waitFor(() => expect(release).toBeDefined());
    const clearing = offlineTravel.clear("late-write"); release!();
    await Promise.all([saving, clearing]);
    expect(await offlineTravel.list("late-write")).toEqual([]); expect(mocks.files.size).toBe(0);
  });

  it("keeps case-sensitive account identifiers isolated", async () => {
    await offlineTravel.save("Account-A", trip, [], experience);
    expect(await offlineTravel.list("account-a")).toEqual([]);
  });
  it("keeps snapshots and files scoped to the authenticated account", async () => {
    const saved = await offlineTravel.save("user-a", trip, [document], experience);
    expect((await offlineTravel.list("user-a"))[0].trip.tripId).toBe("trip");
    expect(await offlineTravel.list("user-b")).toEqual([]);
    await offlineTravel.open(saved.files[0].uri);
    expect(mocks.share).toHaveBeenCalledWith(saved.files[0].uri, expect.objectContaining({ mimeType: "application/pdf" }));
    await offlineTravel.clear("user-a"); expect(await offlineTravel.list("user-a")).toEqual([]); expect(mocks.files.size).toBe(0);
  });
  it("cleans partial downloads and does not save a false complete snapshot", async () => {
    mocks.download.mockResolvedValueOnce({ status: 500 });
    await expect(offlineTravel.save("user-a", trip, [document], experience)).rejects.toThrow(/documentos/);
    expect(await offlineTravel.list("user-a")).toEqual([]); expect(mocks.files.size).toBe(0);
  });
  it("does not leave an in-flight download behind after logout", async () => {
    let finish: (() => void) | undefined;
    mocks.download.mockImplementationOnce(async (_url: string, uri: string) => { mocks.files.add(uri); await new Promise<void>((resolve) => { finish = resolve; }); return { status: 200, uri }; });
    const saving = offlineTravel.save("user-a", trip, [document], experience);
    await vi.waitFor(() => expect(finish).toBeDefined()); await offlineTravel.clear("user-a"); finish!();
    await expect(saving).rejects.toThrow(/sessão/); expect(mocks.files.size).toBe(0);
  });
  it("blocks paths outside the application cache and prevents permission failures from being treated as offline", async () => {
    await expect(offlineTravel.open("file:///other/private.pdf")).rejects.toThrow(/não está disponível/);
    expect(permissionFailure({ response: { status: 403 } })).toBe(true); expect(permissionFailure(new Error("Network Error"))).toBe(false);
  });
});
