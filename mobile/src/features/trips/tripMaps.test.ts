import { describe, expect, it } from "vitest";
import { getMapsDirectionsUrl } from "./tripMaps";

describe("Google Maps trip directions", () => {
  it("uses the coordinate pair as the destination and lets Maps resolve the origin", () => {
    const result = new URL(getMapsDirectionsUrl({ latitude: 0, longitude: -34.877 })!);
    expect(result.pathname).toBe("/maps/dir/");
    expect(result.searchParams.get("destination")).toBe("0,-34.877");
    expect(result.searchParams.get("dir_action")).toBe("navigate");
    expect(result.searchParams.has("origin")).toBe(false);
  });

  it("withholds navigation for missing or invalid coordinates", () => {
    expect(getMapsDirectionsUrl({ latitude: -8.0476 })).toBeUndefined();
    expect(getMapsDirectionsUrl({ latitude: -91, longitude: 0 })).toBeUndefined();
    expect(getMapsDirectionsUrl({ latitude: 0, longitude: Number.NaN })).toBeUndefined();
  });
});
