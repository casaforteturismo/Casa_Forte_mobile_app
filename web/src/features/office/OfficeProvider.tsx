import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "../../App";
import { usePortalData } from "../../data/PortalDataContext";
import { useAgency } from "../../data/AgencyContext";
import { officeApi } from "../../services/officeApi";
import { env } from "../../config/env";
import { useLocation } from "react-router-dom";
import type { OfficeCommand, OfficeSnapshot } from "../../services/generated/office";

type Value = { data: OfficeSnapshot | null; loading: boolean; busy: boolean; error: string; reload: () => Promise<void>; command: (command: OfficeCommand, payload: unknown) => Promise<Record<string, unknown>> };
const Context = createContext<Value | null>(null);
export function OfficeProvider({ children }: { children: ReactNode }) {
  const { auth } = useAuth();
  const portal = usePortalData();
  const agency = useAgency();
  const [data, setData] = useState<OfficeSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const serial = useRef(0);
  const token = auth?.accessToken;
  const { pathname, search } = useLocation();
  const reload = useCallback(async () => {
    if (!token || env.authProvider !== "local") return;
    const current = ++serial.current;
    setLoading(true); setError("");
    try { const next = await officeApi.snapshot(token); if (serial.current === current) setData(next); }
    catch (error) { if (serial.current === current) setError(error instanceof Error ? error.message : "Falha ao carregar a gestão."); }
    finally { if (serial.current === current) setLoading(false); }
  }, [token]);
  useEffect(() => { void reload(); return () => { serial.current += 1; }; }, [reload, pathname, search]);
  const command = async (name: OfficeCommand, payload: unknown) => {
    if (!token) throw new Error("Entre novamente para continuar.");
    if (lock.current) throw new Error("Aguarde a operação em andamento.");
    lock.current = true; setBusy(true);
    serial.current += 1;
    setLoading(false);
    try {
      const result = await officeApi.command(token, name, payload);
      serial.current += 1;
      setLoading(false);
      setData(result.snapshot); setError("");
      if (["settings.publish"].includes(name)) await agency.refresh();
      if (["proposal.convert", "sale.cancel", "participant.save", "contact.update"].includes(name)) void portal.refresh();
      return result.result;
    } finally { lock.current = false; setBusy(false); }
  };
  return <Context.Provider value={{ data, loading, busy, error, reload, command }}>{children}</Context.Provider>;
}
export const useOffice = () => {
  const context = useContext(Context);
  if (!context) throw new Error("OfficeProvider is required");
  return context;
};
