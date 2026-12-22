import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";

const months = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const weekdays = ["S", "T", "Q", "Q", "S", "S", "D"];
const pad = (value: number) => String(value).padStart(2, "0");
const isoDate = (year: number, month: number, day: number) => `${String(year).padStart(4, "0")}-${pad(month + 1)}-${pad(day)}`;
const displayDate = (value: string) => value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");

const parseDate = (text: string) => {
  const formatted = /^\d{8}$/.test(text.trim())
    ? `${text.trim().slice(0, 2)}/${text.trim().slice(2, 4)}/${text.trim().slice(4)}`
    : text.trim();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(formatted);
  if (!match || Number(match[3]) < 1) return "";
  const value = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(value + "T12:00:00");
  return Number.isFinite(date.getTime()) && date.getFullYear() === Number(match[3]) &&
    date.getMonth() + 1 === Number(match[2]) && date.getDate() === Number(match[1]) ? value : "";
};

export function DateField({ label, value, onChange, min, max, required = false, className = "" }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  className?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const calendar = useRef<HTMLDialogElement>(null);
  const emitted = useRef(value);
  const [draft, setDraft] = useState(() => displayDate(value));
  const [view, setView] = useState<"days" | "months" | "years">("days");
  const today = new Date();
  const todayKey = isoDate(today.getFullYear(), today.getMonth(), today.getDate());
  const [page, setPage] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [yearStart, setYearStart] = useState(today.getFullYear() - 5);

  useEffect(() => {
    if (value !== emitted.current) setDraft(displayDate(value));
    emitted.current = value;
  }, [value]);

  const parsed = parseDate(draft);
  let message = "";
  if (draft && !parsed) message = "Informe uma data válida no formato DD/MM/AAAA.";
  else if (parsed && min && parsed < min) message = `Escolha uma data a partir de ${displayDate(min)}.`;
  else if (parsed && max && parsed > max) message = `Escolha uma data até ${displayDate(max)}.`;

  useEffect(() => {
    input.current?.setCustomValidity(message);
  }, [message]);

  const commit = (next: string) => {
    emitted.current = next;
    setDraft(displayDate(next));
    onChange(next);
  };

  const close = () => calendar.current?.close();
  const open = () => {
    const dateKey = parseDate(draft) || min || todayKey;
    const date = new Date(dateKey + "T12:00:00");
    setPage({ year: date.getFullYear(), month: date.getMonth() });
    setYearStart(Math.max(1, Math.min(9988, date.getFullYear() - 5)));
    setView("days");
    calendar.current?.showModal();
    requestAnimationFrame(() => {
      calendar.current?.querySelector<HTMLButtonElement>(`[data-date="${dateKey}"]`)?.focus();
    });
  };

  const choose = (next: string) => {
    commit(next);
    close();
  };

  const yearAllowed = (year: number) => year >= 1 && year <= 9999;
  const shiftMonth = (offset: number) => {
    const date = new Date(isoDate(page.year, page.month, 1) + "T12:00:00");
    date.setMonth(date.getMonth() + offset);
    if (yearAllowed(date.getFullYear())) setPage({ year: date.getFullYear(), month: date.getMonth() });
  };
  const first = new Date(isoDate(page.year, page.month, 1) + "T12:00:00");
  const dayCount = new Date(page.year, page.month + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const previous = new Date(first);
  previous.setMonth(previous.getMonth() - 1);
  const next = new Date(first);
  next.setMonth(next.getMonth() + 1);
  const selected = parseDate(draft);
  const navigate = (direction: number) => {
    if (view === "years") setYearStart(Math.max(1, Math.min(9988, yearStart + direction * 12)));
    else if (view === "months") setPage({ ...page, year: page.year + direction });
    else shiftMonth(direction);
  };
  const canNavigate = (direction: number) => {
    if (view === "years") return direction < 0
      ? yearStart > 1
      : yearStart + 11 < 9999;
    if (view === "months") return yearAllowed(page.year + direction);
    const target = direction < 0 ? previous : next;
    return yearAllowed(target.getFullYear());
  };
  const arrowClass = "grid h-9 w-9 place-items-center rounded-xl text-burgundy hover:bg-beige disabled:opacity-25 focus-visible:outline focus-visible:outline-burgundy";

  return (
    <div className={`min-w-0 ${className}`}>
      <label className="label-row" htmlFor={id}>{label}</label>
      <div className="mt-1 flex min-h-11 items-center overflow-hidden rounded-xl border border-line bg-white focus-within:border-burgundy/50 focus-within:ring-2 focus-within:ring-burgundy/10">
        <input
          aria-describedby={message ? id + "-error" : undefined}
          aria-invalid={Boolean(message)}
          autoComplete="off"
          className="w-full min-w-0 bg-transparent px-3 py-2 text-sm font-semibold text-ink outline-none placeholder:font-normal placeholder:text-muted/60"
          id={id}
          inputMode="numeric"
          maxLength={10}
          onBlur={() => {
            const parsed = parseDate(draft);
            if (parsed) setDraft(displayDate(parsed));
          }}
          onChange={(event) => {
            const text = event.target.value;
            setDraft(text);
            const parsed = parseDate(text);
            emitted.current = parsed;
            onChange(parsed);
          }}
          placeholder="dd/mm/aaaa"
          ref={input}
          required={required}
          value={draft}
        />
        <button aria-label={`Abrir calendário para ${label.toLowerCase()}`} className="m-1 grid h-8 w-9 shrink-0 place-items-center rounded-lg bg-beige/70 text-burgundy transition-colors hover:bg-champagne" onClick={open} type="button">
          <CalendarDays aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
      {message ? <p className="mt-1.5 text-xs font-semibold text-burgundy" id={id + "-error"} role="alert">{message}</p> : null}
      {createPortal(<dialog
        aria-label={`Calendário de ${label.toLowerCase()}`}
        className="w-[calc(100%_-_2rem)] max-w-[340px] overflow-hidden rounded-2xl border border-line bg-porcelain p-0 text-ink shadow-hero backdrop:bg-ink/25 backdrop:backdrop-blur-[2px]"
        onClose={() => input.current?.focus()}
        onCancel={(event) => event.stopPropagation()}
        ref={calendar}
      >
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <CalendarDays aria-hidden="true" className="h-4 w-4 text-burgundy" />
            <h3 className="text-sm font-extrabold">{label}</h3>
          </div>
          <button aria-label="Fechar calendário" className={arrowClass} onClick={close} type="button"><X aria-hidden="true" className="h-4 w-4" /></button>
        </header>
        <div className="p-4">
          {min || max ? (
            <p className="mb-3 rounded-lg bg-beige/70 px-3 py-2 text-xs font-semibold text-muted">
              {min && max ? `Período da viagem de ${displayDate(min)} a ${displayDate(max)}`
                : min ? `A partir de ${displayDate(min)}` : `Até ${displayDate(max!)}`}
            </p>
          ) : null}
          <div className="mb-4 flex items-center justify-between gap-1">
            <button
              aria-label={view === "years" ? "Anos anteriores" : view === "months" ? "Ano anterior" : "Mês anterior"}
              className={arrowClass}
              disabled={!canNavigate(-1)}
              onClick={() => navigate(-1)}
              type="button"
            ><ChevronLeft aria-hidden="true" className="h-4 w-4" /></button>
            <div aria-live="polite" className="flex items-center justify-center gap-1">
              <button className="rounded-lg px-2 py-1.5 text-sm font-extrabold text-burgundy hover:bg-beige" onClick={() => setView(view === "months" ? "days" : "months")} type="button">{months[page.month]}</button>
              <button className="rounded-lg px-2 py-1.5 text-sm font-extrabold text-burgundy hover:bg-beige" onClick={() => {
                if (view !== "years") setYearStart(Math.max(1, Math.min(9988, page.year - 5)));
                setView(view === "years" ? "days" : "years");
              }} type="button">{view === "years" ? `${yearStart}–${Math.min(9999, yearStart + 11)}` : page.year}</button>
            </div>
            <button
              aria-label={view === "years" ? "Próximos anos" : view === "months" ? "Próximo ano" : "Próximo mês"}
              className={arrowClass}
              disabled={!canNavigate(1)}
              onClick={() => navigate(1)}
              type="button"
            ><ChevronRight aria-hidden="true" className="h-4 w-4" /></button>
          </div>
          {view === "days" ? (
            <div>
              <div aria-hidden="true" className="mb-2 grid grid-cols-7 text-center text-[11px] font-bold text-muted">{weekdays.map((day, index) => <span key={index}>{day}</span>)}</div>
              <div aria-label={`${months[page.month]} de ${page.year}`} className="grid grid-cols-7 gap-1">
                {Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} />)}
                {Array.from({ length: dayCount }, (_, index) => {
                  const key = isoDate(page.year, page.month, index + 1);
                  const active = selected === key;
                  return (
                    <button
                      aria-label={displayDate(key)}
                      aria-pressed={active}
                      className={`grid h-9 place-items-center rounded-xl text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-gold disabled:opacity-25 ${active ? "bg-burgundy text-white shadow-sm" : key === todayKey ? "bg-champagne/60 text-burgundy ring-1 ring-inset ring-gold/50 hover:bg-champagne" : "text-ink hover:bg-beige"}`}
                      data-date={key}
                      key={key}
                      onClick={() => choose(key)}
                      onKeyDown={(event) => {
                        const increments: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
                        if (!(event.key in increments)) return;
                        event.preventDefault();
                        const date = new Date(key + "T12:00:00");
                        date.setDate(date.getDate() + increments[event.key]);
                        const target = isoDate(date.getFullYear(), date.getMonth(), date.getDate());
                        if (!yearAllowed(date.getFullYear())) return;
                        setPage({ year: date.getFullYear(), month: date.getMonth() });
                        requestAnimationFrame(() => calendar.current?.querySelector<HTMLButtonElement>(`[data-date="${target}"]`)?.focus());
                      }}
                      type="button"
                    >{index + 1}</button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {(view === "months" ? months : Array.from({ length: 12 }, (_, index) => yearStart + index)).map((item, index) => {
                const isMonth = view === "months";
                const year = isMonth ? page.year : Number(item);
                const month = isMonth ? index : page.month;
                const active = isMonth ? page.month === index : page.year === year;
                const disabled = !yearAllowed(year);
                return (
                  <button className={`rounded-xl px-2 py-3 text-xs font-bold disabled:opacity-25 ${active ? "bg-burgundy text-white" : "bg-beige/60 text-ink hover:bg-champagne/70"}`} disabled={disabled} key={item} onClick={() => { setPage({ year, month }); setView(isMonth ? "days" : "months"); }} type="button">{item}</button>
                );
              })}
            </div>
          )}
        </div>
        <footer className="flex items-center justify-between border-t border-line bg-cream px-5 py-3">
          <button className="rounded-lg px-2 py-1.5 text-xs font-bold text-muted hover:bg-beige" onClick={() => { commit(""); close(); }} type="button">Limpar</button>
          <button className="rounded-lg px-3 py-1.5 text-xs font-extrabold text-burgundy hover:bg-beige" onClick={() => choose(todayKey)} type="button">Hoje</button>
        </footer>
      </dialog>, document.body)}
    </div>
  );
}
