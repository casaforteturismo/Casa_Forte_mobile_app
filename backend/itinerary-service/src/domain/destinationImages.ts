import { config } from "../shared/config.js";
import { inferDestinationImageKey, type DestinationImageKey } from "./destinationImageKey.js";
export type { DestinationImageKey } from "./destinationImageKey.js";

const buildDestinationImageUrl = (key: DestinationImageKey) => {
  const baseUrl = config.destinationImagesBaseUrl?.replace(/\/+$/, "");
  return baseUrl ? `${baseUrl}/${key}.jpg` : undefined;
};

export const resolveDestinationImage = (trip: { destination?: string; title?: string }) => {
  const key = inferDestinationImageKey(trip);
  return key ? { key, imageUrl: buildDestinationImageUrl(key) } : null;
};
