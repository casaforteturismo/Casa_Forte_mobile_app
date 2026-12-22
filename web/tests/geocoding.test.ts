import { describe, expect, it, vi, afterEach } from "vitest";
import { localizeCountry, localizePlaceName } from "../src/utils/placeNames";
import { geocoding } from "../src/services/geocoding";

afterEach(() => vi.unstubAllGlobals());

const feature = (properties: Record<string, string>, latitude = 35.6768601, longitude = 139.7638947) => ({
  type: "Feature", properties, geometry: { type: "Point", coordinates: [longitude, latitude] },
});
const mockPlaces = (...features: ReturnType<typeof feature>[]) => {
  const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ features }) });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
};

describe("place names in Brazilian Portuguese", () => {
  it.each([
    ["Tokyo", "JP", "Tóquio"], ["Tōkyō", "JP", "Tóquio"], ["東京都", "JP", "Tóquio"],
    ["London", "GB", "Londres"], ["New York", "US", "Nova York"], ["Moscow", "RU", "Moscou"],
    ["Lisbon", "PT", "Lisboa"], ["Rome", "IT", "Roma"], ["Shanghai", "CN", "Xangai"],
    ["Muscat", "OM", "Mascate"], ["Tokyo International Airport", "JP", "Aeroporto Internacional de Tóquio"],
    ["England", "GB", "Inglaterra"], ["Scotland", "GB", "Escócia"], ["Bavaria", "DE", "Baviera"],
    ["Tokyo Bay", "JP", "Baía de Tóquio"], ["Chiba Prefecture", "JP", "Chiba"], ["Tokyo Metropolis", "JP", "Tóquio"],
  ])("translates %s in %s to %s", (name, country, expected) => {
    expect(localizePlaceName(name, country)).toBe(expected);
  });

  it("respects country boundaries and preserves establishment names", () => {
    expect(localizePlaceName("Rome", "US")).toBe("Rome");
    expect(localizePlaceName("London", "CA")).toBe("London");
    expect(localizePlaceName("TOKYO-FM", "JP")).toBe("TOKYO-FM");
    expect(localizePlaceName("Recife", "BR")).toBe("Recife");
    expect(localizePlaceName("Nome desconhecido", "")).toBe("Nome desconhecido");
    expect(localizePlaceName("constructor", "JP")).toBe("constructor");
  });

  it.each([["JP", "Japão"], ["US", "Estados Unidos"], ["GB", "Reino Unido"], ["DE", "Alemanha"], ["br", "Brasil"]])("translates country %s", (code, expected) => {
    expect(localizeCountry(code, "original")).toBe(expected);
  });

  it("handles missing or invalid country codes without losing the name", () => {
    expect(localizeCountry("", "Portugal")).toBe("Portugal");
    expect(localizeCountry("invalid", "Original")).toBe("Original");
    expect(localizeCountry("ZZ", "Original")).toBe("Original");
  });

  it("localizes suggestions and deduplicates translated city and state names", async () => {
    const fetcher = mockPlaces(
      feature({ name: "Tokyo", city: "Tōkyō", state: "東京都", country: "Japan", countrycode: "JP" }),
      feature({ name: "Tokyo International Airport", city: "Tokyo", country: "Japan", countrycode: "JP" }),
    );
    const places = await geocoding.search("Tokyo translation", new AbortController().signal);
    expect(places[0]).toEqual({ name: "Tóquio, Japão", latitude: 35.6768601, longitude: 139.7638947 });
    expect(places[1].name).toBe("Aeroporto Internacional de Tóquio, Tóquio, Japão");
    expect(new URL(fetcher.mock.calls[0][0]).searchParams.get("lang")).toBe("en");
  });

  it("localizes reverse lookup without translating street or brand names", async () => {
    mockPlaces(feature({ name: "TOKYO-FM", street: "Sakura Street", city: "Tokyo", state: "東京都", countrycode: "JP", country: "Japan" }));
    const places = await geocoding.reverse(35.1234, 139.1234, new AbortController().signal);
    expect(places[0].name).toBe("Sakura Street, Tóquio, Japão");
  });

  it("searches only cities and removes duplicate city names while preserving distinct regions", async () => {
    const fetcher = mockPlaces(
      feature({ name: "Recife", state: "Pernambuco", countrycode: "BR" }, -8.05, -34.88),
      feature({ name: "Recife", state: "Pernambuco", countrycode: "BR" }, -8.06, -34.89),
      feature({ name: "Recife", state: "Bahia", countrycode: "BR" }, -12, -38),
    );
    const places = await geocoding.searchCities(" Recife ", new AbortController().signal);
    expect(places.map((place) => place.name)).toEqual(["Recife, Pernambuco, Brasil", "Recife, Bahia, Brasil"]);
    const params = new URL(fetcher.mock.calls[0][0]).searchParams;
    expect(params.get("q")).toBe("Recife");
    expect(params.get("layer")).toBe("city");
    expect(params.get("limit")).toBe("6");
  });

  it("caches localized results and propagates cancellation", async () => {
    const fetcher = mockPlaces(feature({ name: "Lisbon", countrycode: "PT", country: "Portugal" }));
    const controller = new AbortController();
    const first = await geocoding.search("Lisbon cache", controller.signal);
    expect((await geocoding.search("Lisbon cache", controller.signal))[0].name).toBe("Lisboa, Portugal");
    expect(first[0].name).toBe("Lisboa, Portugal");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1].signal).toBe(controller.signal);
  });
});
