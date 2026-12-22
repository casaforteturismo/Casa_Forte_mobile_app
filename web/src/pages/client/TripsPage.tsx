import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarDays, ChevronRight, Clock3, MapPin, PlaneTakeoff } from "lucide-react";
import { useAuth } from "../../App";
import type { Trip, TripStatus } from "../../types";
import {
  formatPeriod,
  getDestinationAccent,
  getDestinationImage,
  getDurationDays,
  getStatusColors,
  getStatusLabel,
  getTripCountdownLabel,
  isClientVisibleTrip,
} from "../../mock";
import { usePortalData } from "../../data/PortalDataContext";

const FILTERS: Array<{ value: "ALL" | TripStatus; label: string }> = [
  { value: "ALL", label: "Todas" },
  { value: "IN_PROGRESS", label: "Em viagem" },
  { value: "CONFIRMED", label: "Confirmadas" },
  { value: "DRAFT", label: "Planejamento" },
];

export default function ClientTrips() {
  const { auth } = useAuth();
  const { trips: portalTrips } = usePortalData();
  const navigate = useNavigate();
  const [activeFilter, setActiveFilter] = useState<"ALL" | TripStatus>("ALL");

  const trips = portalTrips.filter(
    (trip) => (Boolean(auth?.accessToken) || trip.clientId === auth?.clientId) && isClientVisibleTrip(trip)
  );
  const filteredTrips =
    activeFilter === "ALL" ? trips : trips.filter((trip) => trip.status === activeFilter);

  return (
    <div className="w-full px-4 py-6 lg:px-8 lg:py-8 xl:px-10 2xl:px-12">
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wide text-muted">Minha agenda</p>
          <h1 className="mt-1 text-3xl font-black text-ink">Viagens</h1>
          <p className="mt-2 text-sm font-semibold text-muted">
            {trips.length} {trips.length === 1 ? "viagem cadastrada" : "viagens cadastradas"}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 rounded-2xl border border-line bg-porcelain p-2 shadow-card">
          {FILTERS.map((filter) => (
            <button
              key={filter.value}
              className={`rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                activeFilter === filter.value
                  ? "bg-burgundy text-white shadow-card"
                  : "text-muted hover:bg-white hover:text-ink"
              }`}
              onClick={() => setActiveFilter(filter.value)}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      {filteredTrips.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {filteredTrips.map((trip) => (
            <TripCard key={trip.tripId} onOpen={() => navigate(`/client/trips/${trip.tripId}`)} trip={trip} />
          ))}
        </div>
      ) : (
        <div className="surface p-10 text-center">
          <PlaneTakeoff className="mx-auto h-12 w-12 text-gold" />
          <p className="mt-4 text-base font-black text-ink">Nenhuma viagem neste filtro</p>
          <p className="mt-2 text-sm font-semibold text-muted">
            Ajuste o filtro para ver outros pacotes cadastrados.
          </p>
        </div>
      )}
    </div>
  );
}

const TripCard = ({ trip, onOpen }: { trip: Trip; onOpen: () => void }) => {
  const days = getDurationDays(trip);

  return (
    <button
      className="group overflow-hidden rounded-3xl border border-line bg-porcelain text-left shadow-card transition hover:-translate-y-0.5 hover:shadow-hero active:scale-[0.99]"
      onClick={onOpen}
    >
      <div className="relative h-52">
        <img
          alt={trip.destination}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
          src={getDestinationImage(trip.imageKey)}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/76 via-ink/20 to-transparent" />
        <span className={`absolute left-4 top-4 h-3 w-3 rounded-full ${getDestinationAccent(trip.imageKey)}`} />
        <div className="absolute bottom-4 left-4 right-4">
          <span className={`status-badge ${getStatusColors(trip.status)}`}>
            {getStatusLabel(trip.status)}
          </span>
          <h2 className="mt-3 text-2xl font-black leading-tight text-white">{trip.destination}</h2>
          <p className="mt-1 truncate text-xs font-bold text-white/76">{trip.title}</p>
        </div>
      </div>

      <div className="p-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white/75 p-3">
            <div className="flex items-center gap-2 text-muted">
              <CalendarDays className="h-4 w-4" />
              <span className="text-[10px] font-black uppercase tracking-wide">Período</span>
            </div>
            <p className="mt-2 text-xs font-extrabold leading-5 text-ink">{formatPeriod(trip)}</p>
          </div>
          <div className="rounded-2xl bg-white/75 p-3">
            <div className="flex items-center gap-2 text-muted">
              <Clock3 className="h-4 w-4" />
              <span className="text-[10px] font-black uppercase tracking-wide">Duração</span>
            </div>
            <p className="mt-2 text-xs font-extrabold leading-5 text-ink">
              {days} {days === 1 ? "dia" : "dias"}
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-xs font-extrabold text-muted">
            <MapPin className="h-4 w-4 flex-shrink-0 text-gold" />
            <span className="truncate">{getTripCountdownLabel(trip)}</span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-black text-burgundy">
            Detalhes
            <ChevronRight className="h-4 w-4" />
          </span>
        </div>
      </div>
    </button>
  );
};
