import type { TripCoordinates } from "../types";

export const getMapsDirectionsUrl = ({ latitude, longitude }: TripCoordinates) => {
  if (typeof latitude !== "number" || typeof longitude !== "number" ||
    !(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return undefined;

  const destination = encodeURIComponent(`${latitude},${longitude}`);
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}&dir_action=navigate`;
};
