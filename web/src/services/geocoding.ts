import { env } from "../config/env";
import { localizeCountry, localizePlaceName } from "../utils/placeNames";

export type GeoPlace = { name: string; latitude: number; longitude: number };

const cache = new Map<string, GeoPlace[]>();
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

export const parseCoordinatePair = (latitude: string, longitude: string) => {
  const decimal = /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/;
  if (!decimal.test(latitude.trim()) || !decimal.test(longitude.trim())) return undefined;
  const lat = Number(latitude.trim().replace(",", "."));
  const lng = Number(longitude.trim().replace(",", "."));
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { latitude: lat, longitude: lng } : undefined;
};

const readPlaces = (body: unknown, reverse: boolean): GeoPlace[] => {
  if (!isRecord(body) || !Array.isArray(body.features)) throw new Error("Resposta de localização inválida.");
  const places: GeoPlace[] = [];
  for (const feature of body.features) {
    if (!isRecord(feature) || !isRecord(feature.properties) || !isRecord(feature.geometry)) continue;
    const point = feature.geometry.coordinates;
    if (feature.geometry.type !== "Point" || !Array.isArray(point) || point.length < 2) continue;
    const [longitude, latitude] = point;
    if (typeof latitude !== "number" || typeof longitude !== "number" || !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) continue;
    const props = feature.properties;
    const text = (key: string) => typeof props[key] === "string" ? (props[key] as string).trim() : "";
    const countryCode = text("countrycode");
    const localized = (key: string) => localizePlaceName(text(key), countryCode);
    const street = [text("street"), text("housenumber")].filter(Boolean).join(", ");
    const parts = [reverse && street ? street : localized("name") || street,
      localized("city") || localized("district") || localized("locality"), localized("state"), localizeCountry(countryCode, text("country"))].filter(Boolean);
    const name = [...new Set(parts)].join(", ").slice(0, 180);
    if (name && !places.some((place) => place.name === name && place.latitude === latitude && place.longitude === longitude)) {
      places.push({ name, latitude, longitude });
    }
  }
  return places;
};

const request = async (path: string, params: URLSearchParams, signal: AbortSignal) => {
  const url = `${env.geocodingBaseUrl.replace(/\/+$/, "")}/${path}?${params}`;
  const cached = cache.get(url);
  if (cached) return cached;
  const response = await fetch(url, { signal, credentials: "omit", headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("Não foi possível consultar a localização.");
  const places = readPlaces(await response.json(), path === "reverse");
  if (cache.size >= 100) cache.delete(cache.keys().next().value!);
  cache.set(url, places);
  return places;
};

export const geocoding = {
  search: (query: string, signal: AbortSignal) => request("api/", new URLSearchParams({ q: query.trim(), limit: "4", lang: "en" }), signal),
  searchCities: async (query: string, signal: AbortSignal) => {
    const places = await request("api/", new URLSearchParams({ q: query.trim(), limit: "6", lang: "en", layer: "city" }), signal);
    return places.filter((place, index) => places.findIndex((candidate) => candidate.name === place.name) === index);
  },
  reverse: (latitude: number, longitude: number, signal: AbortSignal) =>
    request("reverse", new URLSearchParams({ lat: String(latitude), lon: String(longitude), limit: "1", lang: "en" }), signal),
};
