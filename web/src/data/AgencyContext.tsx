import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { officeApi } from "../services/officeApi";
import { env } from "../config/env";
import type { PublishedAgency } from "../services/generated/office";

export const defaultAgency: PublishedAgency = { version: 1, companyName: "Casa Forte Turismo", portalName: "Portal Casa Forte", registrationNumber: "", logoUrl: "", primaryColor: "#4D0C0B", secondaryColor: "#BBA374", supportName: "Equipe Casa Forte", supportEmail: "", supportPhone: "", whatsappNumber: "", privacyUrl: "", about: "", itineraryIntroduction: "Sua viagem organizada em cada detalhe.", satisfactionIntroduction: "Conte como foi sua viagem.", defaultDocumentStatus: "AVAILABLE", requireDocumentReview: false };
const cacheKey = `casa-forte-agency:${env.apiBaseUrl}`;
const validAgency = (value: PublishedAgency) => value?.companyName && /^#[\da-f]{6}$/i.test(value.primaryColor) && /^#[\da-f]{6}$/i.test(value.secondaryColor);
const loadAgency = (): PublishedAgency => {
  if (env.authProvider !== "local" || typeof window === "undefined") return defaultAgency;
  try { const cached = JSON.parse(window.localStorage.getItem(cacheKey) ?? "null") as PublishedAgency; if (validAgency(cached)) return { ...defaultAgency, ...cached }; } catch { /* Public identity caching is optional. */ }
  return defaultAgency;
};
let publishedAgency = loadAgency();
export const getPublishedAgency = () => publishedAgency;
const Context = createContext({ agency: defaultAgency, refresh: async () => {} });
const rgb = (hex: string) => [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)).join(" ");

export function AgencyProvider({ children }: { children: ReactNode }) {
  const [agency, setAgency] = useState(loadAgency);
  const refresh = useCallback(async () => {
    if (env.authProvider !== "local") return;
    try { const next = await officeApi.agency(); if (validAgency(next)) { publishedAgency = next; setAgency(next); try { window.localStorage.setItem(cacheKey, JSON.stringify(next)); } catch { /* Keep the live public identity if storage is full. */ } } } catch { /* Keep the last published identity while reconnecting. */ }
  }, []);
  useEffect(() => { void refresh(); const interval = window.setInterval(() => void refresh(), 60_000); return () => clearInterval(interval); }, [refresh]);
  useEffect(() => {
    document.documentElement.style.setProperty("--brand-primary", rgb(agency.primaryColor));
    document.documentElement.style.setProperty("--brand-secondary", rgb(agency.secondaryColor));
    document.documentElement.style.setProperty("--brand-wine", [1, 3, 5].map((offset) => Math.round(parseInt(agency.primaryColor.slice(offset, offset + 2), 16) * 0.68)).join(" "));
    document.title = agency.portalName;
  }, [agency]);
  return <Context.Provider value={{ agency, refresh }}>{children}</Context.Provider>;
}
export const useAgency = () => useContext(Context);
