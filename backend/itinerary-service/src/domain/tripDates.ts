import { z } from "zod";
import { HttpError } from "../shared/http.js";

export const validateTripPeriod = (startDate: string, endDate: string) => {
  const date = z.iso.date();
  if (!date.safeParse(startDate).success || !date.safeParse(endDate).success ||
      startDate < "0001-01-01" || endDate < startDate) {
    throw new HttpError(400, "Informe datas válidas. O fim da viagem deve ser igual ou posterior ao início.");
  }
};
