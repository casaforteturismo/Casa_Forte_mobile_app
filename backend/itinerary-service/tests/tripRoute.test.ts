import { describe, expect, it } from "vitest";
import { parseTripRoute } from "../src/domain/tripRoute.js";

const leg = {
  legId: "ida", origin: "Recife", destination: "Lisboa", transport: "FLIGHT",
  latitude: 38.7223, longitude: -9.1393,
};
const parse = (change: Record<string, unknown>) => parseTripRoute([{ ...leg, ...change }], "2027-01-01", "2027-01-31");

describe("route origin coordinates", () => {
  it("preserves origin and destination as separate points, including zero and boundary coordinates", () => {
    expect(parse({ originLatitude: 0, originLongitude: 0 })[0]).toMatchObject({ ...leg, originLatitude: 0, originLongitude: 0 });
    expect(parse({ originLatitude: -90, originLongitude: 180 })[0]).toMatchObject({ originLatitude: -90, originLongitude: 180 });
  });

  it.each([
    { originLatitude: 0 }, { originLongitude: 0 },
    { originLatitude: 91, originLongitude: 0 }, { originLatitude: 0, originLongitude: -181 },
    { originLatitude: "-8.05", originLongitude: -34.88 }, { originLatitude: NaN, originLongitude: 0 },
  ])("rejects invalid or incomplete origin coordinates %j", (change) => {
    expect(() => parse(change)).toThrow("origem do trecho 1");
  });

  it("accepts existing and manually entered routes without origin coordinates", () => {
    expect(parse({})[0]).toEqual(leg);
  });
});
