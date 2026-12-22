import { ArrowRight, Navigation } from "lucide-react";
import type { ReactNode } from "react";
import { formatDate } from "../mock";
import type { TripCoordinates, TripRouteLeg } from "../types";
import { getMapsDirectionsUrl } from "../utils/tripMaps";

export const transportLabels: Record<TripRouteLeg["transport"], string> = {
  FLIGHT: "Avião",
  CAR: "Carro",
  BUS: "Ônibus",
  TRAIN: "Trem",
  BOAT: "Barco",
  OTHER: "Outro",
};

export function TripMapDestination({ coordinates, destination, children }: {
  coordinates: TripCoordinates;
  destination: string;
  children: ReactNode;
}) {
  const href = getMapsDirectionsUrl(coordinates);
  const card = "block rounded-xl border border-line bg-porcelain px-3 py-3";
  if (!href) return (
    <div className={card}>
      {children}
      <p className="mt-2 text-xs font-semibold text-muted">Localização a confirmar</p>
    </div>
  );

  return (
    <a
      aria-label={`Traçar rota até ${destination} no Google Maps`}
      className={`${card} transition-colors hover:border-burgundy/30 hover:bg-cream focus-visible:outline focus-visible:outline-burgundy`}
      href={href}
      rel="noopener noreferrer"
      target="_blank"
    >
      {children}
      <span className="mt-2 inline-flex items-center gap-2 text-xs font-extrabold text-burgundy">
        <Navigation aria-hidden="true" className="h-3.5 w-3.5" /> Traçar rota no Maps
      </span>
    </a>
  );
}

export function TripRouteList({ legs }: { legs: TripRouteLeg[] }) {
  return (
    <ol className="space-y-2.5">
      {legs.map((leg, index) => (
        <li key={leg.legId}>
          <TripMapDestination coordinates={leg} destination={leg.destination}>
            <div className="flex items-start gap-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-wine/10 text-xs font-extrabold text-burgundy" aria-label={`Trecho ${index + 1}`}>
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 break-words text-sm font-extrabold text-ink">
                  <span className="min-w-0">{leg.origin}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-burgundy" aria-hidden="true" />
                  <span className="min-w-0">{leg.destination}</span>
                </p>
                <p className="mt-0.5 text-xs font-semibold text-muted">
                  {[transportLabels[leg.transport], leg.date ? formatDate(leg.date) : undefined, leg.time].filter(Boolean).join(" · ")}
                </p>
              </div>
            </div>
          </TripMapDestination>
        </li>
      ))}
    </ol>
  );
}
