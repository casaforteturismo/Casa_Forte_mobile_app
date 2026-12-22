import { z } from "zod";

export const coordinateFields = {
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional()
};

type CoordinatePair = { latitude?: number; longitude?: number };

export const hasCoordinatePair = ({ latitude, longitude }: CoordinatePair) =>
  latitude !== undefined && longitude !== undefined;

export const coordinatesArePaired = ({ latitude, longitude }: CoordinatePair) =>
  (latitude === undefined) === (longitude === undefined);
