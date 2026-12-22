import { useEffect, useId, useRef, useState } from "react";
import { Check, LoaderCircle, MapPin } from "lucide-react";
import { geocoding, parseCoordinatePair, type GeoPlace } from "../../services/geocoding";
import { TripCoordinatesFields, type CoordinatesDraft } from "./TripCoordinatesFields";

type LocationDraft = CoordinatesDraft & { name: string };
type Lookup = { kind: "search"; query: string } | { kind: "reverse"; latitude: number; longitude: number };
const fieldClass = "mt-1 w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2 text-sm font-semibold text-ink focus:border-burgundy/50 focus:outline-none focus:ring-2 focus:ring-burgundy/10";

export function TripLocationFields({ label, placeholder, value, onChange, coordinateLabelSuffix = "" }: {
  label: string;
  placeholder: string;
  value: LocationDraft;
  onChange: (change: Partial<LocationDraft>) => void;
  coordinateLabelSuffix?: string;
}) {
  const id = useId();
  const callback = useRef(onChange);
  callback.current = onChange;
  const revision = useRef(0);
  const [lookup, setLookup] = useState<Lookup | null>(() =>
    value.name.trim().length >= 3 && !value.latitude && !value.longitude ? { kind: "search", query: value.name } : null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(Boolean(lookup));
  const [matches, setMatches] = useState<GeoPlace[]>([]);

  const schedule = (next: Lookup | null) => {
    revision.current += 1;
    setMatches([]);
    setStatus("");
    setBusy(Boolean(next));
    setLookup(next);
  };

  useEffect(() => {
    if (!lookup) return;
    const controller = new AbortController();
    let active = true;
    const current = revision.current;
    const timeout = window.setTimeout(async () => {
      setBusy(true);
      const deadline = window.setTimeout(() => controller.abort(), 12000);
      try {
        const places = lookup.kind === "search"
          ? await geocoding.search(lookup.query, controller.signal)
          : await geocoding.reverse(lookup.latitude, lookup.longitude, controller.signal);
        if (!active || controller.signal.aborted || revision.current !== current) return;
        const place = places[0];
        if (!place) {
          setStatus("Local não encontrado. Informe um endereço mais completo ou preencha o nome e as coordenadas manualmente.");
          return;
        }
        if (lookup.kind === "search") {
          callback.current({ name: place.name, latitude: String(place.latitude), longitude: String(place.longitude) });
          setMatches(places);
          setStatus(`Local encontrado: ${place.name}. Confira o ponto ou escolha outra opção abaixo.`);
        } else {
          // Preserve the exact coordinates supplied by the seller.
          callback.current({ name: place.name });
          setStatus(`Local identificado: ${place.name}.`);
        }
      } catch {
        if (active && revision.current === current) setStatus("Busca indisponível. Tente novamente ou preencha o local e as coordenadas manualmente.");
      } finally {
        window.clearTimeout(deadline);
        if (active && revision.current === current) setBusy(false);
      }
    }, 700);
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [lookup]);

  const changeCoordinates = (change: Partial<CoordinatesDraft>) => {
    const next = { ...value, ...change };
    const coordinates = parseCoordinatePair(next.latitude, next.longitude);
    callback.current(change);
    schedule(coordinates ? { kind: "reverse", ...coordinates } : null);
    if (!coordinates && next.latitude && next.longitude) setStatus("Confira as coordenadas. Latitude de -90 a 90 e longitude de -180 a 180.");
  };

  const choose = (place: GeoPlace) => {
    schedule(null);
    callback.current({ name: place.name, latitude: String(place.latitude), longitude: String(place.longitude) });
    setStatus(`Local selecionado: ${place.name}.`);
  };

  return (
    <div className="min-w-0 rounded-xl border border-line bg-white/60 p-3 sm:col-span-3">
      <label>
        <span className="label-row inline-flex items-center gap-1.5"><MapPin className="h-3 w-3" aria-hidden="true" />{label}</span>
        <input
          aria-describedby={`${id}-status`}
          autoComplete="off"
          className={fieldClass}
          maxLength={180}
          onChange={(event) => {
            const name = event.target.value;
            callback.current({ name, latitude: "", longitude: "" });
            schedule(name.trim().length >= 3 ? { kind: "search", query: name } : null);
          }}
          placeholder={placeholder}
          required
          value={value.name}
        />
      </label>
      <TripCoordinatesFields className="mt-3" labelSuffix={coordinateLabelSuffix} value={value} onChange={changeCoordinates} />
      <div aria-live="polite" className="mt-2 text-xs leading-relaxed text-muted" id={`${id}-status`} role="status">
        {busy ? <span className="inline-flex items-center gap-1.5"><LoaderCircle className="h-3 w-3 animate-spin" aria-hidden="true" />Buscando localização...</span>
          : status || "Digite o local ou informe latitude e longitude para identificar o endereço."}
      </div>
      {!busy && (status.startsWith("Busca indisponível") || status.startsWith("Local não encontrado")) ? (
        <button className="mt-2 text-xs font-bold text-burgundy underline" type="button" onClick={() => {
          const coordinates = parseCoordinatePair(value.latitude, value.longitude);
          schedule(coordinates ? { kind: "reverse", ...coordinates } : value.name.trim().length >= 3 ? { kind: "search", query: value.name } : null);
        }}>Buscar novamente</button>
      ) : null}
      {!busy && matches.length > 0 ? (
        <div aria-label={`Locais encontrados para ${label.toLowerCase()}`} className="mt-2 space-y-1">
          {matches.map((place, index) => (
            <button
              className="flex w-full items-start gap-2 rounded-lg border border-line px-2 py-2 text-left text-xs text-ink hover:border-burgundy/40 hover:bg-cream"
              key={`${place.latitude},${place.longitude},${place.name}`}
              onClick={() => choose(place)}
              type="button"
            >
              {index === 0 ? <Check className="mt-0.5 h-3 w-3 shrink-0 text-pine" aria-hidden="true" /> : <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-muted" aria-hidden="true" />}
              <span>{place.name}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
