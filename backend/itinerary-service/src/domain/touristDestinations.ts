import { z } from "zod";
import { coordinateFields, coordinatesArePaired, hasCoordinatePair } from "./coordinates.js";
import { HttpError } from "../shared/http.js";

export const touristDestinationSchema = z
  .object({
    destinationId: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(160),
    address: z.string().trim().min(1).max(300),
    ...coordinateFields
  })
  .strict()
  .refine(
    coordinatesArePaired,
    "Latitude and longitude must be provided together"
  );

export const touristDestinationsSchema = z
  .array(touristDestinationSchema)
  .max(50)
  .refine(
    (destinations) =>
      new Set(destinations.map(({ destinationId }) => destinationId)).size === destinations.length,
    "Destination IDs must be unique"
  );

export type TouristDestination = z.infer<typeof touristDestinationSchema>;

export const validateTouristCoordinates = (destinations: TouristDestination[], previous: TouristDestination[] = []) => {
  for (const [index, destination] of destinations.entries()) {
    if (hasCoordinatePair(destination)) continue;
    const legacy = previous.find((item) => item.destinationId === destination.destinationId);
    if (legacy && !hasCoordinatePair(legacy) && legacy.name === destination.name && legacy.address === destination.address) continue;
    throw new HttpError(400, `Informe a latitude e a longitude do ponto turístico ${index + 1}.`);
  }
};
