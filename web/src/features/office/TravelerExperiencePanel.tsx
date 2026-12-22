import { useEffect, useState } from "react";
import { useAuth } from "../../App";
import { officeApi } from "../../services/officeApi";
import { portalApi, PortalApiError } from "../../services/portalApi";
import { offlineTrips, type OfflinePdf } from "../../services/offlineTrips";
import { prepareOfflineShell } from "../../services/offlineShell";
import { env } from "../../config/env";
import type { TravelerExperience } from "../../services/generated/office";
import type { Trip, TravelDocument } from "../../types";
import { inputClass, message } from "./ui";

const checklistLabels: Record<string, string> = { documents: "Conferir documentos e vouchers", baggage: "Organizar bagagem", insurance: "Conferir seguro e assistência", checkin: "Realizar check-in quando disponível", emergency: "Salvar contatos de emergência" };
export function TravelerExperiencePanel({ trip, documents }: { trip: Trip; documents: TravelDocument[] }) {
  const { auth } = useAuth();
  const [experience, setExperience] = useState<TravelerExperience | null>(null); const [error, setError] = useState("");
  const [loading, setLoading] = useState(true); const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false); const [offline, setOffline] = useState(false); const [savedAt, setSavedAt] = useState("");
  const [pdfs, setPdfs] = useState<Array<{ key: string; name: string; blob: Blob }>>([]);
  const [score, setScore] = useState("10"); const [comment, setComment] = useState("");
  const token = auth?.accessToken; const userId = auth?.clientId;
  useEffect(() => {
    setExperience(null); setPdfs([]); setOffline(false); setSavedAt(""); setError("");
    if (!token || !userId || env.authProvider !== "local") return;
    setLoading(true);
    let active = true;
    const load = async () => {
      try { const result = await officeApi.experience(token, trip.tripId); if (active) { setExperience(result); setOffline(false); } }
      catch (error) { if (error instanceof PortalApiError && [401, 403, 404].includes(error.status)) { if (active) setError(message(error)); return; } try { const cached = (await offlineTrips.list(userId)).find((item) => item.trip.tripId === trip.tripId); if (active && cached) { setExperience(cached.experience); setSavedAt(cached.savedAt); setOffline(true); } else if (active) setError(message(error)); } catch { if (active) setError(message(error)); } }
      try { const documents = await offlineTrips.pdfs(userId, trip.tripId); if (active) setPdfs(documents); } catch { /* Offline saving is optional. */ }
    };
    void load().finally(() => { if (active) setLoading(false); }); return () => { active = false; };
  }, [token, userId, trip.tripId, attempt]);
  if (!token || !userId || env.authProvider !== "local") return null;
  if (!experience) return <section className="surface space-y-3 p-5"><p className="text-sm text-muted" role={error ? "alert" : "status"}>{loading ? "Carregando suas reservas e roteiro…" : error || "Não foi possível carregar os detalhes da viagem."}</p>{!loading ? <button className="btn-secondary" onClick={() => setAttempt((value) => value + 1)} type="button">Tentar novamente</button> : null}</section>;
  const act = async (work: () => Promise<void>) => { if (busy) return; setBusy(true); setError(""); try { await work(); } catch (error) { setError(message(error)); } finally { setBusy(false); } };
  const save = async () => {
    const generation = offlineTrips.generation(userId);
    const files: OfflinePdf[] = [];
    await prepareOfflineShell();
    for (const document of documents.filter((item) => item.status === "AVAILABLE")) {
      const signed = await portalApi.createDocumentDownloadUrl(token, trip.tripId, document.documentId);
      const response = await fetch(signed.url, { credentials: "omit" });
      if (!response.ok) throw new Error("Não foi possível salvar um dos PDFs. Tente novamente com conexão.");
      files.push({ documentId: document.documentId, name: document.fileName, blob: await response.blob() });
    }
    await offlineTrips.save(userId, trip, documents, experience, files, generation);
    setSavedAt(new Date().toISOString()); setPdfs(await offlineTrips.pdfs(userId, trip.tripId));
  };
  return <section className="space-y-5" aria-label="Sua experiência de viagem">
    <section className="surface space-y-3 p-5"><h2 className="text-xl font-extrabold">Sua viagem organizada</h2>{experience.groupName ? <p className="text-sm font-semibold text-muted">Grupo: {experience.groupName}</p> : null}<p className="text-xs leading-6 text-muted">{offline ? "Você está consultando a cópia salva neste navegador." : "Consulte as reservas e o roteiro publicados pela equipe."}{savedAt ? ` Cópia offline salva em ${new Date(savedAt).toLocaleString("pt-BR")}.` : ""}</p><button className="btn-secondary disabled:opacity-50" disabled={busy || offline} onClick={() => void act(save)} type="button">{busy ? "Aguarde…" : "Salvar viagem e PDFs para uso offline"}</button>{pdfs.map((file) => <button className="block text-left text-sm font-bold text-burgundy underline" key={file.key} onClick={() => { const url = URL.createObjectURL(file.blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = file.name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }} type="button">Abrir PDF salvo: {file.name}</button>)}</section>
    {experience.notifications.filter((item) => !item.readAt).map((item) => <article className="rounded-xl border border-gold/30 bg-champagne/30 p-4" key={item.notificationId}><h3 className="text-sm font-extrabold">{item.title}</h3><p className="mt-1 text-sm leading-6 text-muted">{item.message}</p></article>)}
    {experience.itinerary ? <section className="surface space-y-4 p-5"><h2 className="text-xl font-extrabold">{experience.itinerary.title}</h2><p className="whitespace-pre-wrap text-sm leading-7 text-muted">{experience.itinerary.introduction}</p>{experience.itinerary.days.map((day) => <article className="rounded-xl border border-line bg-white p-4" key={day.date}><h3 className="font-extrabold">{day.date.split("-").reverse().join("/")} · {day.title}</h3><ol className="mt-3 space-y-3">{day.activities.map((activity) => <li className="border-l-2 border-gold/50 pl-3" key={activity.activityId}><p className="text-sm font-bold">{activity.time ? `${activity.time} · ` : ""}{activity.title}</p><p className="mt-1 text-xs text-muted">{activity.location}</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-muted">{activity.notes}</p></li>)}</ol></article>)}</section> : null}
    {experience.services.length ? <section className="surface space-y-3 p-5"><h2 className="text-xl font-extrabold">Reservas e serviços</h2>{experience.services.map((service) => <article className="rounded-xl border border-line bg-white p-4" key={service.serviceId}><h3 className="font-extrabold">{service.title}</h3><p className="mt-2 text-sm text-muted">{service.date.split("-").reverse().join("/")}{service.time ? ` às ${service.time} · ${service.timezone}` : ""}</p>{service.reference ? <p className="mt-2 text-sm font-bold">Reserva: {service.reference}</p> : null}<p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-muted">{service.description}</p><p className="mt-1 text-sm text-muted">{service.address}</p><p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-muted">{service.publicNotes}</p><p className="mt-2 text-xs font-bold text-burgundy">{service.status === "CONFIRMED" ? "Confirmado" : "Confirmação em andamento"}</p></article>)}</section> : null}
    <section className="surface space-y-3 p-5"><h2 className="text-xl font-extrabold">Meu checklist antes da partida</h2>{experience.checklist.items.map((item) => <label className="flex items-center gap-3 rounded-xl border border-line bg-white p-3 text-sm font-semibold" key={item.key}><input checked={item.done} className="accent-burgundy" disabled={busy || offline} onChange={(event) => void act(async () => { const checklist = await officeApi.checklist(token, trip.tripId, { version: experience.checklist.version, items: experience.checklist.items.map((entry) => entry.key === item.key ? { ...entry, done: event.target.checked } : entry) }); setExperience({ ...experience, checklist }); })} type="checkbox" />{checklistLabels[item.key]}</label>)}</section>
    {experience.surveys.filter((item) => !item.responded).map((survey) => <form className="surface space-y-4 p-5" key={survey.caseId} onSubmit={(event) => { event.preventDefault(); void act(async () => { await officeApi.survey(token, trip.tripId, survey.caseId, { score: Number(score), comment }); setExperience({ ...experience, surveys: experience.surveys.map((item) => item.caseId === survey.caseId ? { ...item, responded: true } : item) }); }); }}><h2 className="text-xl font-extrabold">Como foi sua viagem?</h2><label className="block"><span className="label-row">Sua avaliação de 0 a 10</span><select aria-label="Sua avaliação de 0 a 10" className={inputClass} onChange={(event) => setScore(event.target.value)} value={score}>{Array.from({ length: 11 }, (_, score) => <option key={score} value={score}>{score}</option>)}</select></label><label className="block"><span className="label-row">Comentários sobre a experiência</span><textarea className={inputClass} maxLength={4000} onChange={(event) => setComment(event.target.value)} rows={3} value={comment} /></label><button className="btn-primary" disabled={busy || offline} type="submit">Enviar avaliação</button></form>)}
    {error ? <p className="rounded-xl bg-burgundy/5 p-3 text-sm font-semibold text-burgundy" role="alert">{error}</p> : null}
  </section>;
}
