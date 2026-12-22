import { z } from "zod";
import { HttpError } from "../shared/http.js";
import { coordinateFields, coordinatesArePaired, hasCoordinatePair } from "./coordinates.js";

const routeLegSchema = z.strictObject({
  legId: z.string().trim().min(1).max(80),
  origin: z.string().trim().min(1).max(180),
  destination: z.string().trim().min(1).max(180),
  originLatitude: coordinateFields.latitude,
  originLongitude: coordinateFields.longitude,
  transport: z.enum(["FLIGHT", "CAR", "BUS", "TRAIN", "BOAT", "OTHER"]),
  date: z.iso.date().optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  ...coordinateFields
}).refine(coordinatesArePaired, { path: ["latitude"], message: "Latitude e longitude devem ser informadas juntas." })
  .refine((leg) => coordinatesArePaired({ latitude: leg.originLatitude, longitude: leg.originLongitude }), {
    path: ["originLatitude"], message: "Latitude e longitude da origem devem ser informadas juntas.",
  });

const routeSchema = z.array(routeLegSchema).max(30);

export type TripRouteLeg = z.infer<typeof routeLegSchema>;

export const parseTripRoute = (input: unknown, startDate: string, endDate: string, previous: TripRouteLeg[] = []): TripRouteLeg[] => {
  const result = routeSchema.safeParse(input);
  if (!result.success) {
    const issuePath = result.error.issues[0]?.path ?? [];
    const index = issuePath[0];
    if (typeof index === "number" && (issuePath[1] === "originLatitude" || issuePath[1] === "originLongitude")) {
      throw new HttpError(400, `Informe latitude e longitude válidas para a origem do trecho ${index + 1}.`);
    }
    if (typeof index === "number" && (issuePath[1] === "latitude" || issuePath[1] === "longitude")) {
      throw new HttpError(400, `Informe latitude e longitude válidas para o destino do trecho ${index + 1}.`);
    }
    const label = typeof index === "number" ? `o trecho ${index + 1}` : "os trechos da rota";
    throw new HttpError(400, `Revise ${label}. Informe origem, destino e transporte, e use data e horário válidos quando preenchidos.`);
  }
  if (result.data.some((leg) => leg.date) && (!z.iso.date().safeParse(startDate).success ||
    !z.iso.date().safeParse(endDate).success || endDate < startDate)) {
    throw new HttpError(400, "Informe um período válido para a viagem antes de datar os trechos.");
  }

  const ids = new Set<string>();
  for (const [index, leg] of result.data.entries()) {
    if (ids.has(leg.legId)) throw new HttpError(400, "A rota contém um trecho duplicado.");
    ids.add(leg.legId);
    if (leg.date && (leg.date < startDate || leg.date > endDate)) {
      throw new HttpError(400, `A data do trecho ${index + 1} está fora do período da viagem.`);
    }
    if (!hasCoordinatePair(leg)) {
      const legacy = previous.find((item) => item.legId === leg.legId);
      if (!legacy || hasCoordinatePair(legacy) || legacy.destination !== leg.destination) {
        throw new HttpError(400, `Informe a latitude e a longitude do destino do trecho ${index + 1}.`);
      }
    }
  }
  return result.data;
};

export const tripEditConflict = () =>
  new HttpError(409, "A viagem foi alterada durante a edição. Recarregue os dados antes de salvar novamente.");

export const nextTripUpdateTime = (previous?: string) => {
  const timestamp = Date.parse(previous ?? "");
  return new Date(Math.max(Date.now(), Number.isNaN(timestamp) ? 0 : timestamp + 1)).toISOString();
};
