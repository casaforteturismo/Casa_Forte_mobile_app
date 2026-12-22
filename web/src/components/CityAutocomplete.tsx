import { useEffect, useId, useRef, useState } from "react";
import { LoaderCircle, MapPin } from "lucide-react";
import { geocoding, type GeoPlace } from "../services/geocoding";

export function CityAutocomplete({ label, value, onChange, placeholder, required = false }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  required?: boolean;
}) {
  const id = useId();
  const revision = useRef(0);
  const [query, setQuery] = useState<{ text: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [matches, setMatches] = useState<GeoPlace[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const expanded = open && matches.length > 0;

  const schedule = (text: string | null) => {
    revision.current += 1;
    const next = text && text.trim().length >= 3 ? text.trim() : null;
    setQuery(next ? { text: next } : null);
    setMatches([]);
    setActiveIndex(-1);
    setBusy(Boolean(next));
    setStatus("");
  };

  useEffect(() => {
    if (!query) return;
    let active = true;
    const current = revision.current;
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      const deadline = window.setTimeout(() => controller.abort(), 12000);
      try {
        const places = await geocoding.searchCities(query.text, controller.signal);
        if (!active || controller.signal.aborted || revision.current !== current) return;
        setMatches(places);
        setStatus(places.length ? `${places.length} cidades encontradas. Use as setas e Enter para selecionar.`
          : "Nenhuma cidade encontrada. Tente incluir o estado ou país, ou mantenha o local digitado.");
      } catch {
        if (active && revision.current === current) setStatus("Não foi possível buscar cidades. Tente novamente ou mantenha o local digitado.");
      } finally {
        window.clearTimeout(deadline);
        if (active && revision.current === current) setBusy(false);
      }
    }, 500);
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [query]);

  const choose = (place: GeoPlace) => {
    schedule(null);
    setOpen(false);
    onChange(place.name);
  };

  return (
    <div className="relative min-w-0" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) {
        setOpen(false);
        schedule(null);
      }
    }}>
      <label className="label-row" htmlFor={id}>{label}</label>
      <div className="relative">
        <input
          aria-activedescendant={expanded && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
          aria-autocomplete="list"
          aria-controls={expanded ? `${id}-cities` : undefined}
          aria-describedby={open ? `${id}-status` : undefined}
          aria-expanded={expanded}
          autoComplete="off"
          className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 pr-9 text-sm font-semibold text-ink outline-none focus:border-burgundy/40"
          id={id}
          maxLength={180}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(true);
            schedule(event.target.value);
          }}
          onFocus={() => { setOpen(true); schedule(value); }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              schedule(null);
            } else if (expanded && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
              event.preventDefault();
              setActiveIndex((index) => event.key === "ArrowDown"
                ? (index + 1) % matches.length : (index <= 0 ? matches.length : index) - 1);
            } else if (expanded && event.key === "Enter") {
              event.preventDefault();
              if (activeIndex >= 0) choose(matches[activeIndex]);
            }
          }}
          placeholder={placeholder}
          required={required}
          role="combobox"
          value={value}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true">
          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
        </span>
      </div>
      {open ? (
        <p className="mt-1 text-[11px] leading-relaxed text-muted" id={`${id}-status`} role="status">
          {busy ? "Buscando cidades..." : status || "Digite pelo menos 3 letras para ver as cidades."}
        </p>
      ) : null}
      {expanded ? (
        <ul aria-label={`Cidades para ${label.toLowerCase()}`} className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-xl border border-line bg-white p-1 shadow-lg" id={`${id}-cities`} role="listbox">
          {matches.map((place, index) => (
            <li key={place.name} role="presentation">
              <button
                aria-selected={index === activeIndex}
                className={`flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-ink hover:bg-cream ${index === activeIndex ? "bg-cream" : ""}`}
                id={`${id}-option-${index}`}
                onClick={() => choose(place)}
                onMouseDown={(event) => event.preventDefault()}
                role="option"
                tabIndex={-1}
                type="button"
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-burgundy" aria-hidden="true" />
                <span>{place.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
