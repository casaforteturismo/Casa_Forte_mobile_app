import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Clock3, X } from "lucide-react";

const pad = (value: number) => String(value).padStart(2, "0");
const parseTime = (text: string) => {
  const value = text.trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(value) ?? /^(\d{1,2})(\d{2})$/.exec(value);
  return match && Number(match[1]) < 24 && Number(match[2]) < 60
    ? `${pad(Number(match[1]))}:${match[2]}` : "";
};

export function TimeField({ label, value, onChange, className = "" }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLDialogElement>(null);
  const emitted = useRef(value);
  const [draft, setDraft] = useState(value);
  const [hour, setHour] = useState("00");
  const [minute, setMinute] = useState("00");
  const [view, setView] = useState<"hours" | "minutes">("hours");
  const [focused, setFocused] = useState(0);
  const message = draft && !parseTime(draft) ? "Informe um horário válido de 00:00 a 23:59." : "";

  useEffect(() => {
    if (value !== emitted.current) setDraft(value);
    emitted.current = value;
  }, [value]);

  useEffect(() => { input.current?.setCustomValidity(message); }, [message]);

  const commit = (next: string) => {
    emitted.current = next;
    setDraft(next);
    onChange(next);
  };
  const close = () => picker.current?.close();
  const focusOption = (index: number, afterRender = false) => {
    setFocused(index);
    const focus = () => picker.current?.querySelector<HTMLButtonElement>(`[data-time="${index}"]`)?.focus();
    if (afterRender) requestAnimationFrame(focus);
    else focus();
  };
  const changeView = (next: "hours" | "minutes") => {
    setView(next);
    focusOption(Number(next === "hours" ? hour : minute), true);
  };
  const open = () => {
    const [nextHour, nextMinute] = (parseTime(draft) || "00:00").split(":");
    setHour(nextHour);
    setMinute(nextMinute);
    setView("hours");
    picker.current?.showModal();
    focusOption(Number(nextHour), true);
  };

  return (
    <div className={`min-w-0 ${className}`}>
      <label className="label-row" htmlFor={id}>{label}</label>
      <div className="mt-1 flex min-h-11 items-center overflow-hidden rounded-xl border border-line bg-white focus-within:border-burgundy/50 focus-within:ring-2 focus-within:ring-burgundy/10">
        <input
          aria-describedby={message ? `${id}-error` : undefined}
          aria-invalid={Boolean(message)}
          autoComplete="off"
          className="w-full min-w-0 bg-transparent px-3 py-2 text-sm font-semibold tabular-nums text-ink outline-none placeholder:font-normal placeholder:text-muted/60"
          id={id}
          inputMode="numeric"
          maxLength={5}
          onBlur={() => { const parsed = parseTime(draft); if (parsed) setDraft(parsed); }}
          onChange={(event) => {
            const text = event.target.value;
            setDraft(text);
            const parsed = parseTime(text);
            emitted.current = parsed;
            onChange(parsed);
          }}
          placeholder="hh:mm"
          ref={input}
          value={draft}
        />
        <button
          aria-label={`Escolher ${label.toLowerCase()}`}
          aria-haspopup="dialog"
          className="m-1 grid h-8 w-9 shrink-0 place-items-center rounded-lg bg-beige/70 text-burgundy transition-colors hover:bg-champagne focus-visible:outline focus-visible:outline-burgundy"
          onClick={open}
          type="button"
        ><Clock3 aria-hidden="true" className="h-4 w-4" /></button>
      </div>
      {message ? <p className="mt-1.5 text-xs font-semibold text-burgundy" id={`${id}-error`} role="alert">{message}</p> : null}
      {createPortal(<dialog
        aria-label={`Selecionar ${label.toLowerCase()}`}
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%_-_2rem)] max-w-[360px] overflow-y-auto rounded-2xl border border-line bg-porcelain p-0 text-ink shadow-hero backdrop:bg-ink/25 backdrop:backdrop-blur-[2px]"
        onCancel={(event) => event.stopPropagation()}
        onClose={() => input.current?.focus()}
        ref={picker}
      >
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Clock3 aria-hidden="true" className="h-4 w-4 text-burgundy" />
            <h3 className="text-sm font-extrabold">{label}</h3>
          </div>
          <button aria-label="Fechar seletor de horário" className="grid h-8 w-8 place-items-center rounded-xl text-burgundy hover:bg-beige" onClick={close} type="button"><X aria-hidden="true" className="h-4 w-4" /></button>
        </header>
        <div className="px-5 pb-4 pt-5">
          <div className="flex items-center justify-center gap-3">
            {(["hours", "minutes"] as const).map((part, index) => (
              <div className="contents" key={part}>
                {index ? <span aria-hidden="true" className="pb-5 text-3xl font-semibold text-muted/60">:</span> : null}
                <button
                  aria-label={part === "hours" ? "Escolher hora" : "Escolher minuto"}
                  aria-pressed={view === part}
                  className="group text-center"
                  onClick={() => changeView(part)}
                  type="button"
                >
                  <span className={`block min-w-20 rounded-2xl border px-4 py-3 text-3xl font-extrabold tabular-nums transition-colors ${view === part ? "border-burgundy/20 bg-burgundy text-white shadow-sm" : "border-line bg-cream text-ink group-hover:bg-beige"}`}>{part === "hours" ? hour : minute}</span>
                  <span className="mt-2 block text-[10px] font-extrabold uppercase tracking-wider text-muted">{part === "hours" ? "Hora" : "Minuto"}</span>
                </button>
              </div>
            ))}
          </div>
          <p className="mb-3 mt-4 text-center text-xs font-semibold text-muted">{view === "hours" ? "Escolha a hora" : "Escolha os minutos"} · formato 24 horas</p>
          <div aria-label={view === "hours" ? "Horas" : "Minutos"} className="h-52 overflow-y-auto overscroll-contain rounded-xl border border-line bg-white/60 p-2" role="group">
            <div className="grid grid-cols-6 gap-1.5">
              {Array.from({ length: view === "hours" ? 24 : 60 }, (_, index) => {
                const text = pad(index);
                const selected = text === (view === "hours" ? hour : minute);
                return <button
                  aria-label={`${text} ${view === "hours" ? "horas" : "minutos"}`}
                  aria-pressed={selected}
                  className={`grid h-10 place-items-center rounded-lg text-sm font-bold tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-gold ${selected ? "bg-burgundy text-white shadow-sm" : "text-ink hover:bg-beige"}`}
                  data-time={index}
                  key={`${view}-${index}`}
                  onClick={() => {
                    if (view === "hours") { setHour(text); changeView("minutes"); }
                    else { setMinute(text); setFocused(index); }
                  }}
                  onFocus={() => setFocused(index)}
                  onKeyDown={(event) => {
                    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -6, ArrowDown: 6 };
                    if (!(event.key in steps)) return;
                    event.preventDefault();
                    focusOption(Math.max(0, Math.min((view === "hours" ? 24 : 60) - 1, index + steps[event.key])));
                  }}
                  tabIndex={index === focused ? 0 : -1}
                  type="button"
                >{text}</button>;
              })}
            </div>
          </div>
        </div>
        <footer className="flex items-center justify-between gap-3 border-t border-line bg-cream px-5 py-3">
          <button className="rounded-lg px-2 py-2 text-xs font-bold text-muted hover:bg-beige" onClick={() => { commit(""); close(); }} type="button">Limpar</button>
          <button className="rounded-xl bg-burgundy px-4 py-2.5 text-xs font-extrabold text-white transition-colors hover:bg-wine" onClick={() => { commit(`${hour}:${minute}`); close(); }} type="button">Confirmar horário</button>
        </footer>
      </dialog>, document.body)}
    </div>
  );
}
