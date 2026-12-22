import type { Trip } from "./types";

const dayLength = 86_400_000;

// Date-only values represent a calendar day, independent of UTC/device offset.
const calendarDay = (value?: string): number | null => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.getTime() : null;
};

const todayTimestamp = (now: Date) => Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

export function isClientTripHistory(trip: Trip, now = new Date()): boolean {
  if (trip.status === "IN_PROGRESS") return false;
  if (trip.status === "COMPLETED") return true;
  const end = calendarDay(trip.endDate) ?? calendarDay(trip.startDate);
  return end !== null && end < todayTimestamp(now);
}

export function getClientTrips(trips: Trip[], now = new Date()): Trip[] {
  const today = todayTimestamp(now);
  const priority = (trip: Trip) => {
    if (trip.status === "IN_PROGRESS") return 0;
    if (trip.status === "COMPLETED") return 4;
    const end = calendarDay(trip.endDate) ?? calendarDay(trip.startDate);
    if (end !== null && end < today) return 3;
    return trip.status === "CONFIRMED" ? 1 : 2;
  };
  return trips.filter((trip) => trip.status !== "CANCELLED").sort((left, right) => {
    const group = priority(left) - priority(right);
    if (group) return group;
    const leftDate = calendarDay(left.startDate);
    const rightDate = calendarDay(right.startDate);
    if (leftDate === null) return rightDate === null ? 0 : 1;
    if (rightDate === null) return -1;
    return priority(left) >= 3 ? rightDate - leftDate : leftDate - rightDate;
  });
}

export function getClientTripMoment(trip: Trip, now = new Date()): string {
  if (trip.status === "CANCELLED") return "Viagem cancelada";
  if (trip.status === "COMPLETED") return "Boas lembranças da sua viagem";
  if (trip.status === "IN_PROGRESS") return "Aproveite sua viagem";
  if (trip.status !== "CONFIRMED") return "Sua viagem está em preparação";
  if (isClientTripHistory(trip, now)) return "Boas lembranças da sua viagem";
  const start = calendarDay(trip.startDate);
  if (start === null) return "Data de início a confirmar";
  const days = Math.round((start - todayTimestamp(now)) / dayLength);
  if (days === 0) return "Sua viagem começa hoje";
  if (days === 1) return "Sua viagem começa amanhã";
  if (days > 1) return `Faltam ${days} dias para sua viagem`;
  return "Aproveite sua viagem";
}
