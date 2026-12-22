import type { Trip } from "@features/trips/types";
import type { AdminClient } from "./adminApi";

export const matchesSearch = (query: string, ...fields: Array<string | undefined>) => {
  const normalize = (value: string) => value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const text = normalize(fields.filter(Boolean).join(" "));
  return normalize(query).trim().split(/\s+/).every((word) => text.includes(word));
};

export const clientAccessLabel = (client: AdminClient) => {
  if (!client.active) return "Inativo";
  return client.passwordSetupRequired ? "Convite pendente" : "Ativo";
};

export const formatDateInput = (value: string) => {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join("/");
};

export const parseTripDateInput = (value: string) => {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return undefined;

  const [, day, month, year] = match;
  const iso = `${year}-${month}-${day}`;
  const date = new Date(`${iso}T00:00:00.000Z`);
  if (year === "0000" || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) {
    return undefined;
  }
  return iso;
};

export const formatTripPeriod = ({ startDate, endDate }: Trip) => {
  const format = (date?: string) => date?.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
  const start = format(startDate);
  const end = format(endDate);
  if (start && end && start !== end) return `${start} a ${end}`;
  return start || end || "Datas a confirmar";
};

const localDateKey = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

export const getUpcomingTrips = (trips: Trip[], now = new Date()) => {
  const today = localDateKey(now);
  return trips
    .filter(({ startDate, status }) => startDate && startDate >= today &&
      (status === "DRAFT" || status === "CONFIRMED" || status === "BLOCKED"))
    .sort((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? ""));
};
