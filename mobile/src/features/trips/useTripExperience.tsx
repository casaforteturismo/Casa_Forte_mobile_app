import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiClient } from "@services/api/apiClient";
import { env } from "@config/env";
import { getDisplayErrorMessage } from "@shared/errors";
import type { Trip } from "./types";
import type { TravelerExperience } from "./officeContract";
import { offlineTravel, permissionFailure, type OfflineTravel } from "./offlineTravel";
import type { TravelDocument } from "@features/documents/types";
import { availableTripDocuments } from "./clientExperience";

type ExperienceState = {
  tripId: string;
  experience: TravelerExperience | null;
  loading: boolean;
  error?: string;
  offline: boolean;
  savedAt?: string;
  files: OfflineTravel["files"];
};
const empty: ExperienceState = { tripId: "", experience: null, loading: false, offline: false, files: [] };

export function useTripExperience(trip: Trip | null, scope: string) {
  const [state, setState] = useState<ExperienceState>(empty);
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  const lock = useRef(false);
  const current = useRef({ tripId: trip?.tripId, scope });
  current.current = { tripId: trip?.tripId, scope };
  const tripId = trip?.tripId ?? "";

  const refresh = useCallback(async () => {
    if (!tripId || !scope || env.authProvider !== "local" || lock.current) return;
    const request = ++revision.current;
    const active = () => request === revision.current && current.current.tripId === tripId && current.current.scope === scope;
    setState((previous) => ({ ...(previous.tripId === tripId ? previous : empty), tripId, loading: true, error: undefined }));
    try {
      const response = await apiClient.get<{ data: TravelerExperience }>(`/trips/${encodeURIComponent(tripId)}/experience`);
      if (!active()) return;
      if (response.data.data.tripId !== tripId) throw new Error("As informações recebidas não correspondem à viagem selecionada.");
      const saved = (await offlineTravel.list(scope).catch(() => [])).find((item) => item.trip.tripId === tripId);
      if (active()) setState({ tripId, experience: response.data.data, loading: false, offline: false, files: saved?.files ?? [], savedAt: saved?.savedAt });
    } catch (failure) {
      if (!active()) return;
      const saved = permissionFailure(failure) ? undefined : (await offlineTravel.list(scope).catch(() => [])).find((item) => item.trip.tripId === tripId);
      if (!active()) return;
      setState(saved ? { tripId, experience: saved.experience, loading: false, offline: true, files: saved.files, savedAt: saved.savedAt }
        : { ...empty, tripId, error: getDisplayErrorMessage(failure) });
    }
  }, [tripId, scope]);

  useEffect(() => {
    setBusy(false);
    lock.current = false;
    void refresh();
    return () => { revision.current += 1; };
  }, [refresh]);

  const visible = state.tripId === tripId ? state : { ...empty, tripId, loading: Boolean(tripId) && env.authProvider === "local" };

  const run = async (work: (experience: TravelerExperience) => Promise<Partial<ExperienceState> | void>) => {
    if (lock.current || !visible.experience) return;
    if (visible.offline) throw new Error("Conecte-se para atualizar sua viagem.");
    const operation = ++revision.current;
    lock.current = true;
    setBusy(true);
    try {
      const change = await work(visible.experience);
      if (operation === revision.current && current.current.tripId === tripId && current.current.scope === scope && change) {
        setState((previous) => ({ ...previous, ...change, loading: false }));
      }
    } finally {
      if (operation === revision.current) {
        lock.current = false;
        setBusy(false);
        setState((previous) => ({ ...previous, loading: false }));
      }
    }
  };

  const toggleChecklist = async (key: string) => run(async (experience) => {
    const response = await apiClient.post<{ data: TravelerExperience["checklist"] }>(`/trips/${encodeURIComponent(tripId)}/checklist`, {
      version: experience.checklist.version,
      items: experience.checklist.items.map((item) => item.key === key ? { ...item, done: !item.done } : item)
    });
    return { experience: { ...experience, checklist: response.data.data } };
  });

  const save = async (documents: TravelDocument[]) => run(async (experience) => {
    if (!trip) return;
    const record = await offlineTravel.save(scope, trip, availableTripDocuments(documents, trip.tripId), experience);
    return { savedAt: record.savedAt, files: record.files };
  });

  const submitSurvey = async (caseId: string, score: number, comment: string) => run(async (experience) => {
    if (!Number.isInteger(score) || score < 0 || score > 10) throw new Error("Escolha uma nota de 0 a 10.");
    await apiClient.post(`/trips/${encodeURIComponent(tripId)}/survey/${encodeURIComponent(caseId)}`, { score, comment: comment.trim() });
    return { experience: { ...experience, surveys: experience.surveys.map((item) => item.caseId === caseId ? { ...item, responded: true } : item) } };
  });

  return { ...visible, busy, refresh, toggleChecklist, save, submitSurvey };
}

export type TripExperienceResource = ReturnType<typeof useTripExperience>;
const Context = createContext<TripExperienceResource | null>(null);
export const TripExperienceProvider = Context.Provider;
export function useTravelerExperience() {
  const value = useContext(Context);
  if (!value) throw new Error("A experiência da viagem deve ser usada dentro do contexto do cliente.");
  return value;
}
