import { ArrowDown, ArrowUp, Plus, Route, Trash2 } from "lucide-react";
import { transportLabels } from "../../components/TripRoute";
import type { TripRouteLeg } from "../../types";
import { withCoordinateDraft, type WithCoordinateDraft } from "./TripCoordinatesFields";
import { TripLocationFields } from "./TripLocationFields";
import { DateField } from "../../components/DateField";
import { TimeField } from "../../components/TimeField";

const fieldClass = "mt-1 w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2 text-sm font-semibold text-ink focus:border-burgundy/50 focus:outline-none focus:ring-2 focus:ring-burgundy/10";

export type TripRouteDraft = Omit<WithCoordinateDraft<TripRouteLeg>, "originLatitude" | "originLongitude"> & {
  originLatitude: string;
  originLongitude: string;
};

export const withRouteCoordinateDraft = (leg: TripRouteLeg): TripRouteDraft => ({
  ...withCoordinateDraft(leg),
  originLatitude: leg.originLatitude?.toString() ?? "",
  originLongitude: leg.originLongitude?.toString() ?? "",
});

export function TripRouteFields({ legs, origin, startDate, endDate, onChange }: {
  legs: TripRouteDraft[];
  origin: string;
  startDate: string;
  endDate: string;
  onChange: (legs: TripRouteDraft[]) => void;
}) {
  const addLeg = () => {
    onChange([...legs, {
      legId: globalThis.crypto?.randomUUID?.() ?? `trecho-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      origin: legs[legs.length - 1]?.destination ?? origin.trim(),
      originLatitude: legs[legs.length - 1]?.latitude ?? "",
      originLongitude: legs[legs.length - 1]?.longitude ?? "",
      destination: "",
      transport: "FLIGHT",
      latitude: "",
      longitude: "",
    }]);
  };

  const updateLeg = (legId: string, change: Partial<TripRouteDraft>) => {
    onChange(legs.map((leg) => leg.legId === legId ? { ...leg, ...change } : leg));
  };

  const moveLeg = (index: number, offset: number) => {
    const next = [...legs];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    onChange(next);
  };

  return (
    <section className="rounded-2xl border border-line bg-cream p-4 sm:col-span-2" aria-labelledby="trip-route-editor">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="icon-tile"><Route className="h-5 w-5" aria-hidden="true" /></span>
          <div>
            <h3 className="scroll-mt-4 text-base font-extrabold text-ink" id="trip-route-editor" tabIndex={-1}>Rota da viagem</h3>
            <p className="text-xs text-muted">Busque origem e destino ou informe as coordenadas. O local é identificado automaticamente.</p>
          </div>
        </div>
        <button className="btn-secondary inline-flex items-center gap-2 px-3 py-2 disabled:opacity-50" disabled={legs.length >= 30} onClick={addLeg} type="button">
          <Plus className="h-4 w-4" aria-hidden="true" /> Adicionar trecho
        </button>
      </div>
      {legs.length ? (
        <ol className="mt-4 space-y-3">
          {legs.map((leg, index) => (
            <li className="min-w-0 rounded-xl border border-line bg-porcelain p-3 sm:p-4" key={leg.legId}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-extrabold text-ink">Trecho {index + 1}</h4>
                <div className="flex items-center gap-1">
                  {[
                    { label: "Subir", icon: ArrowUp, offset: -1, disabled: index === 0 },
                    { label: "Descer", icon: ArrowDown, offset: 1, disabled: index === legs.length - 1 },
                  ].map(({ label, icon: Icon, offset, disabled }) => (
                    <button
                      aria-label={`${label} trecho ${index + 1}`}
                      className="rounded-lg p-2 text-burgundy hover:bg-beige disabled:opacity-30"
                      disabled={disabled}
                      key={label}
                      onClick={() => moveLeg(index, offset)}
                      type="button"
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ))}
                  <button
                    aria-label={`Remover trecho ${index + 1}`}
                    className="rounded-lg p-2 text-burgundy hover:bg-red-50"
                    onClick={() => onChange(legs.filter((item) => item.legId !== leg.legId))}
                    type="button"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-6">
                <TripLocationFields
                  label="Origem"
                  placeholder="Ex.: Recife, PE, Brasil"
                  coordinateLabelSuffix=" da origem"
                  value={{ name: leg.origin, latitude: leg.originLatitude, longitude: leg.originLongitude }}
                  onChange={({ name, latitude, longitude }) => updateLeg(leg.legId, {
                    ...(name !== undefined ? { origin: name } : {}),
                    ...(latitude !== undefined ? { originLatitude: latitude } : {}),
                    ...(longitude !== undefined ? { originLongitude: longitude } : {}),
                  })}
                />
                <TripLocationFields
                  label="Destino do trecho"
                  placeholder="Ex.: Lisboa, Portugal"
                  value={{ name: leg.destination, latitude: leg.latitude, longitude: leg.longitude }}
                  onChange={({ name, ...coordinates }) => updateLeg(leg.legId, {
                    ...coordinates, ...(name !== undefined ? { destination: name } : {}),
                  })}
                />
                <div className="sm:col-span-2">
                  <label className="label-row" htmlFor={`transport-${leg.legId}`}>Transporte</label>
                  <select className={fieldClass} id={`transport-${leg.legId}`} onChange={(event) => updateLeg(leg.legId, { transport: event.target.value as TripRouteLeg["transport"] })} value={leg.transport}>
                    {Object.entries(transportLabels).map(([transport, label]) => <option key={transport} value={transport}>{label}</option>)}
                  </select>
                </div>
                <DateField
                  className="sm:col-span-2"
                  label="Data da saída"
                  max={endDate || undefined}
                  min={startDate || undefined}
                  onChange={(date) => updateLeg(leg.legId, { date: date || undefined })}
                  value={leg.date ?? ""}
                />
                <TimeField
                  className="sm:col-span-2"
                  label="Horário local"
                  onChange={(time) => updateLeg(leg.legId, { time: time || undefined })}
                  value={leg.time ?? ""}
                />
              </div>
            </li>
          ))}
        </ol>
      ) : <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-4 text-sm text-muted">Nenhum trecho adicionado.</p>}
      <p className="mt-3 text-[11px] text-muted">Busca por <a className="underline" href="https://photon.komoot.io" rel="noreferrer" target="_blank">Photon</a> · Dados © <a className="underline" href="https://www.openstreetmap.org/copyright" rel="noreferrer" target="_blank">OpenStreetMap</a></p>
    </section>
  );
}
