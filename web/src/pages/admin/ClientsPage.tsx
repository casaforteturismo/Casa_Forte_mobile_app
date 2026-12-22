import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, ChevronRight, Mail, Plane, Plus, Search, Users, X } from "lucide-react";
import { useAuth } from "../../App";
import { usePortalData } from "../../data/PortalDataContext";
import { formatPeriod, getDestinationImage, getStatusColors, getStatusLabel } from "../../mock";
import { clientActivationContract, type ClientProfileState, type InviteClientInput } from "../../services/generated/clientActivation";
import { PortalApiError, portalApi } from "../../services/portalApi";
import type { Client, Trip } from "../../types";
import { openClientContact } from "../../utils/browserActions";
import { clientPath, clientTripsPath, matchesCrmSearch } from "./crm";
import { ClientProfileDetails, ClientProfileFields, profileFieldClass } from "./ClientProfileFields";
import { env } from "../../config/env";

const emptyForm: Omit<InviteClientInput, "role"> = { name: "", email: "" };
type Feedback = { message: string; success: boolean };
type ProfileResult = { clientId: string } & ({ data: ClientProfileState } | { error: string });

const clientAccess = (client: Client) => {
  if (client.active === false) return { label: "Inativo", color: "bg-stone-100 text-stone-700" };
  if (client.passwordSetupRequired) return { label: "Convite pendente", color: "bg-amber-50 text-amber-800" };
  return { label: "Ativo", color: "bg-emerald-50 text-emerald-800" };
};

const initials = (name: string) => name.trim().split(/\s+/)
  .filter(Boolean).map((part) => part[0]).filter((_, index, letters) => index === 0 || index === letters.length - 1)
  .join("").toUpperCase();

function ClientProfile({ client, trips, isLoading, error, onRetry, sendingClientId, onResend, profile, onEdit, onRetryProfile }: {
  client: Client;
  trips: Trip[];
  isLoading: boolean;
  error?: string;
  onRetry: () => void;
  sendingClientId?: string;
  onResend: () => void;
  profile?: ProfileResult;
  onEdit: (data: ClientProfileState) => void;
  onRetryProfile: () => void;
}) {
  const access = clientAccess(client);
  const counts = [
    { label: "Viagens", value: trips.length },
    { label: "Confirmadas", value: trips.filter((trip) => trip.status === "CONFIRMED").length },
    { label: "Em viagem", value: trips.filter((trip) => trip.status === "IN_PROGRESS").length },
  ];

  return (
    <div className="min-w-0 space-y-5">
      <section className="overflow-hidden rounded-2xl border border-line bg-porcelain shadow-card" aria-labelledby="client-name">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-5 py-6 sm:px-6">
          <div className="flex min-w-0 items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-wine text-lg font-bold text-champagne sm:h-16 sm:w-16" aria-hidden="true">
              {initials(client.name)}
            </div>
            <div className="min-w-0">
              <h2 id="client-name" className="break-words text-2xl font-extrabold tracking-tight text-ink">{client.name}</h2>
              {client.email ? (
                <p className="mt-1 flex items-center gap-2 break-all text-sm text-muted">
                  <Mail className="h-4 w-4 shrink-0" aria-hidden="true" /> {client.email}
                </p>
              ) : null}
              <span className={`status-badge mt-2 ${access.color}`}>{access.label}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {client.email ? <button className="btn-secondary px-3 py-2" onClick={() => openClientContact(client)}>Contato</button> : null}
            {client.active !== false && client.passwordSetupRequired ? (
              <button className="btn-secondary px-3 py-2 disabled:opacity-60" disabled={Boolean(sendingClientId)} onClick={onResend}>
                {sendingClientId === client.clientId ? "Enviando…" : "Reenviar convite"}
              </button>
            ) : null}
          </div>
        </div>
        <dl className="grid grid-cols-3 divide-x divide-line">
          {counts.map(({ value, label }) => (
            <div className="min-w-0 px-3 py-4 sm:px-6" key={label}>
              <dt className="text-xs font-semibold text-muted sm:text-sm">{label}</dt>
              <dd className="mt-1 text-xl font-extrabold text-ink sm:text-2xl">{isLoading || error ? "—" : value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="overflow-hidden rounded-2xl border border-line bg-porcelain shadow-card" aria-labelledby="client-profile-data">
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
          <h2 className="text-lg font-extrabold tracking-tight text-ink" id="client-profile-data">Dados cadastrais</h2>
          {profile && "data" in profile ? (
            <button className="btn-secondary px-3 py-2" onClick={() => onEdit(profile.data)}>Editar dados</button>
          ) : null}
        </header>
        {!profile ? <p className="px-5 pb-4 text-sm text-muted sm:px-6" role="status">Carregando dados cadastrais…</p> : "error" in profile ? (
          <div className="flex flex-wrap items-center gap-3 px-5 pb-4 text-sm text-burgundy sm:px-6" role="alert">
            <p>{profile.error}</p>
            <button className="btn-secondary px-3 py-2" onClick={onRetryProfile}>Tentar novamente</button>
          </div>
        ) : <ClientProfileDetails profile={profile.data.profile} />}
      </section>

      <section className="overflow-hidden rounded-2xl border border-line bg-porcelain shadow-card" aria-labelledby="client-history">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <h2 className="text-lg font-extrabold tracking-tight text-ink" id="client-history">Histórico de viagens</h2>
          {env.authProvider === "local" ? <Link className="btn-secondary px-3 py-2.5" to={`/admin/opportunities?clientId=${encodeURIComponent(client.clientId)}`}>Oportunidades comerciais</Link> : null}
          {client.active !== false ? (
            <Link className="btn-primary inline-flex items-center gap-2 px-3 py-2.5" to={clientTripsPath(client.clientId, "new")}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Nova viagem
            </Link>
          ) : null}
        </header>

        {isLoading ? <p className="px-6 py-8 text-sm text-muted" role="status">Carregando viagens…</p> : error ? (
          <div className="space-y-3 px-6 py-8 text-sm text-burgundy" role="alert">
            <p>{error}</p>
            <button className="btn-secondary px-3 py-2" onClick={onRetry}>Tentar novamente</button>
          </div>
        ) : trips.length ? (
          <>
            <ul className="divide-y divide-line">
              {trips.map((trip) => (
                <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-4 transition-colors hover:bg-beige/35 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:px-6" key={trip.tripId}>
                  <div className="flex min-w-0 items-center gap-3">
                    <img alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" loading="lazy" src={trip.imageUrl || getDestinationImage(trip.imageKey)} />
                    <div className="min-w-0">
                      <p className="break-words text-sm font-extrabold text-ink">{trip.title || trip.destination}</p>
                      {trip.origin ? <p className="text-xs text-muted">{trip.origin} → {trip.destination}</p> : null}
                      {trip.title && trip.title !== trip.destination ? <p className="break-words text-xs text-muted">{trip.destination}</p> : null}
                      <p className="mt-1 text-xs text-muted">
                        {formatPeriod(trip)}
                        {trip.routeLegs?.length ? ` · ${trip.routeLegs.length} ${trip.routeLegs.length === 1 ? "trecho" : "trechos"}` : ""}
                      </p>
                    </div>
                  </div>
                  <span className={`status-badge justify-self-start ${getStatusColors(trip.status)}`}>{getStatusLabel(trip.status)}</span>
                  <div className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1 sm:col-span-1">
                    <Link
                      aria-label={`Editar ${trip.title || trip.destination}`}
                      className="inline-flex items-center gap-1.5 rounded-lg py-1.5 text-xs font-extrabold text-burgundy hover:underline"
                      to={clientTripsPath(client.clientId, { tripId: trip.tripId })}
                    >
                      Editar <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    <Link
                      aria-label={`Editar rota de ${trip.title || trip.destination}`}
                      className="rounded-lg py-1.5 text-xs font-extrabold text-burgundy hover:underline"
                      to={clientTripsPath(client.clientId, { tripId: trip.tripId, section: "route" })}
                    >
                      Editar rota
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
            <div className="border-t border-line px-5 py-3.5 sm:px-6">
              <Link className="inline-flex items-center gap-2 text-xs font-extrabold text-burgundy hover:underline" to={clientTripsPath(client.clientId)}>
                Gerenciar viagens e documentos <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </>
        ) : (
          <div className="grid justify-items-center gap-3 px-6 py-10 text-center">
            <div className="icon-tile"><Plane className="h-5 w-5" aria-hidden="true" /></div>
            <p className="text-sm text-muted">Este cliente ainda não tem viagens cadastradas.</p>
          </div>
        )}
      </section>
    </div>
  );
}

export default function AdminClients() {
  const { clientId } = useParams();
  const navigate = useNavigate();
  const { state } = useLocation();
  const { auth, createClient, listUsers, resendClientActivation } = useAuth();
  const { trips, isLoading: tripsLoading, error: tripsError, refresh: refreshTrips } = usePortalData();
  const [clients, setClients] = useState<Client[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [profileResult, setProfileResult] = useState<ProfileResult>();
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [editing, setEditing] = useState<{ clientId: string; version: number }>();
  const [formError, setFormError] = useState("");
  const [feedback, setFeedback] = useState<Feedback>();
  const [isSaving, setIsSaving] = useState(false);
  const [sendingClientId, setSendingClientId] = useState<string>();
  const dialog = useRef<HTMLDialogElement>(null);
  const saving = useRef(false);
  const sending = useRef(false);

  const refreshClients = useCallback(async () => {
    setIsLoading(true);
    setLoadError("");
    try {
      const users = await listUsers("CLIENT");
      setClients(users.map((user) => ({
        clientId: user.clientId,
        name: user.username,
        email: user.email,
        phone: "",
        tripsCount: 0,
        active: user.active,
        passwordSetupRequired: user.passwordSetupRequired ?? false,
      })));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Não foi possível carregar os clientes.");
    } finally {
      setIsLoading(false);
    }
  }, [listUsers]);

  useEffect(() => { void refreshClients(); }, [refreshClients]);

  const visibleClients = useMemo(() => clients
    .filter((client) => matchesCrmSearch(search, client.name, client.email))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")), [clients, search]);
  const tripsByClient = useMemo(() => {
    const groups = new Map<string, Trip[]>();
    for (const trip of [...trips].sort((a, b) => b.startDate.localeCompare(a.startDate))) {
      if (!trip.clientId) continue;
      const clientTrips = groups.get(trip.clientId) ?? [];
      clientTrips.push(trip);
      groups.set(trip.clientId, clientTrips);
    }
    return groups;
  }, [trips]);
  const selected = clientId ? clients.find((client) => client.clientId === clientId) : visibleClients[0];
  const selectedId = selected?.clientId;
  const accessToken = auth?.accessToken;
  const profile = profileResult?.clientId === selectedId ? profileResult : undefined;
  const notice = feedback ?? (typeof state?.tripFeedback === "string" ? { message: state.tripFeedback, success: true } : undefined);

  useEffect(() => {
    if (!selectedId || !accessToken) return;
    let current = true;
    setProfileResult(undefined);
    portalApi.getClientProfile(accessToken, selectedId).then((data) => {
      if (current) setProfileResult({ clientId: selectedId, data });
    }).catch((error: unknown) => {
      if (current) setProfileResult({
        clientId: selectedId,
        error: error instanceof Error ? error.message : "Não foi possível carregar os dados cadastrais.",
      });
    });
    return () => { current = false; };
  }, [accessToken, selectedId, profileAttempt]);

  const openForm = (client?: Client, current?: ClientProfileState) => {
    const isEdit = client && current;
    setEditing(isEdit ? { clientId: client.clientId, version: current.version } : undefined);
    setForm(isEdit ? { name: client.name, email: client.email, profile: current.profile } : emptyForm);
    setFormError("");
    dialog.current?.showModal();
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLInputElement>("input:not([readonly])")?.focus());
  };

  const saveClient = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving.current) return;
    const name = form.name.trim();
    if (!name) {
      setFormError("Informe o nome completo do cliente.");
      return;
    }
    saving.current = true;
    setIsSaving(true);
    setFormError("");
    try {
      if (editing) {
        if (!accessToken) throw new Error("Sua sessão expirou. Entre novamente para editar a ficha.");
        const data = await portalApi.updateClientProfile(accessToken, editing.clientId, { profile: form.profile ?? {}, version: editing.version });
        setProfileResult({ clientId: editing.clientId, data });
        setFeedback({ message: "Dados cadastrais atualizados.", success: true });
        dialog.current?.close();
        return;
      }
      const result = await createClient({ name, email: form.email.trim(), profile: form.profile });
      const client = result.client;
      if (!result.success || !client) {
        setFormError(result.message);
        return;
      }
      setClients((current) => [client, ...current.filter((item) => item.clientId !== client.clientId)]);
      setSearch("");
      setFeedback({ message: result.message, success: true });
      dialog.current?.close();
      navigate(clientPath(client.clientId));
    } catch (error) {
      if (editing && error instanceof PortalApiError && error.status === 409) {
        setProfileAttempt((attempt) => attempt + 1);
        setFormError("A ficha foi alterada por outra operação. Feche e reabra o formulário para revisar os dados atuais.");
      } else {
        setFormError(error instanceof Error ? error.message : "Não foi possível salvar o cadastro. Tente novamente.");
      }
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  };

  const resendInvitation = async (client: Client) => {
    if (sending.current) return;
    sending.current = true;
    setSendingClientId(client.clientId);
    setFeedback(undefined);
    try {
      await resendClientActivation(client.clientId);
      setFeedback({ success: true, message: `Convite reenviado para ${client.email}.` });
    } catch (error) {
      setFeedback({ success: false, message: error instanceof Error ? error.message : "Não foi possível reenviar o convite." });
    } finally {
      sending.current = false;
      setSendingClientId(undefined);
    }
  };

  return (
    <div className="mx-auto max-w-screen-2xl p-4 sm:p-6 xl:p-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">Clientes</h1>
          <p className="mt-1.5 text-sm text-muted">
            {isLoading ? "Carregando carteira…" : `${clients.length} ${clients.length === 1 ? "cliente cadastrado" : "clientes cadastrados"}`}
          </p>
        </div>
        <button className="btn-primary inline-flex items-center gap-2 disabled:opacity-60" disabled={isLoading} onClick={() => openForm()}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Novo cliente
        </button>
      </header>

      {notice ? (
        <p className={`mb-4 rounded-xl border px-4 py-3 text-sm font-semibold ${notice.success ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-800"}`} role={notice.success ? "status" : "alert"}>
          {notice.message}
        </p>
      ) : null}
      {loadError ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          <p>{loadError}</p>
          <button className="btn-secondary px-3 py-2" onClick={() => void refreshClients()}>Tentar novamente</button>
        </div>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(260px,310px)_minmax(0,1fr)]">
        <section aria-label="Carteira de clientes" className={`min-w-0 overflow-hidden rounded-2xl border border-line bg-porcelain shadow-card ${clientId ? "hidden xl:block" : ""}`}>
          <div className="border-b border-line px-4 py-3">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input
                aria-label="Buscar por nome ou e-mail"
                className="w-full rounded-xl border border-line bg-white py-2.5 pl-9 pr-3 text-sm text-ink placeholder:text-muted focus:border-burgundy/50 focus:outline-none focus:ring-2 focus:ring-burgundy/10"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por nome ou e-mail"
                type="search"
                value={search}
              />
            </label>
          </div>
          {!visibleClients.length ? (
            <p className="px-5 py-8 text-sm text-muted" role={isLoading ? "status" : undefined}>
              {isLoading ? "Carregando clientes…" : loadError ? "Carteira indisponível." : search.trim() ? "Nenhum cliente encontrado." : "Nenhum cliente cadastrado."}
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {visibleClients.map((client) => {
                const active = selected?.clientId === client.clientId;
                const access = clientAccess(client);
                const tripCount = tripsByClient.get(client.clientId)?.length ?? 0;
                return (
                  <li key={client.clientId}>
                    <Link
                      aria-current={active ? "page" : undefined}
                      className={`flex min-w-0 items-center gap-3 border-l-[3px] px-4 py-3.5 transition-colors focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-burgundy ${active ? "border-burgundy bg-champagne/35" : "border-transparent hover:bg-beige/50"}`}
                      onClick={() => setFeedback(undefined)}
                      to={clientPath(client.clientId)}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-wine/10 text-xs font-extrabold text-burgundy" aria-hidden="true">{initials(client.name)}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-extrabold text-ink">{client.name}</p>
                        <p className="mt-0.5 truncate text-xs text-muted">{client.email}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <span className={`status-badge px-1.5 py-0.5 text-[10px] ${access.color}`}>{access.label}</span>
                          {tripsLoading || tripsError ? null : <span className="text-[11px] text-muted">{tripCount} {tripCount === 1 ? "viagem" : "viagens"}</span>}
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-burgundy" aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className={`min-w-0 ${clientId ? "" : "hidden xl:block"}`}>
          {clientId ? (
            <Link className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-burgundy hover:underline xl:hidden" to="/admin/clients">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Todos os clientes
            </Link>
          ) : null}
          {selected ? (
            <ClientProfile
              client={selected}
              trips={tripsByClient.get(selected.clientId) ?? []}
              isLoading={tripsLoading}
              error={tripsError}
              onRetry={() => void refreshTrips()}
              sendingClientId={sendingClientId}
              onResend={() => void resendInvitation(selected)}
              profile={profile}
              onEdit={(data) => openForm(selected, data)}
              onRetryProfile={() => setProfileAttempt((attempt) => attempt + 1)}
            />
          ) : (
            <div className="grid min-h-56 place-content-center justify-items-center gap-3 rounded-2xl border border-line bg-porcelain px-5 py-8 text-center">
              <div className="icon-tile"><Users className="h-5 w-5" aria-hidden="true" /></div>
              <p className="text-sm text-muted">{isLoading ? "Carregando ficha…" : loadError ? "Ficha indisponível." : clientId ? "Cliente não encontrado." : "As fichas dos clientes aparecem aqui."}</p>
              {clientId && !isLoading && !loadError ? <Link className="text-sm font-bold text-burgundy hover:underline" to="/admin/clients">Voltar aos clientes</Link> : null}
            </div>
          )}
        </div>
      </div>

      <dialog
        aria-labelledby="client-form-title"
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%_-_2rem)] max-w-3xl overflow-hidden rounded-2xl bg-porcelain p-0 text-ink shadow-hero backdrop:bg-ink/45 backdrop:backdrop-blur-sm"
        onCancel={(event) => { if (saving.current) event.preventDefault(); }}
        ref={dialog}
      >
        <form className="flex max-h-[calc(100dvh-2rem)] flex-col" onSubmit={(event) => void saveClient(event)}>
          <header className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <h2 className="text-xl font-extrabold" id="client-form-title">{editing ? "Editar dados cadastrais" : "Novo cliente"}</h2>
              <p className="mt-1 text-sm leading-5 text-muted">
                {editing ? form.name : "Nome e e-mail são obrigatórios. O cliente recebe a senha temporária por e-mail."}
              </p>
            </div>
            <button aria-label="Fechar formulário" className="shrink-0 rounded-lg p-2 text-muted hover:bg-beige" disabled={isSaving} onClick={() => dialog.current?.close()} type="button">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
            <fieldset className="min-w-0 space-y-5" disabled={isSaving}>
              {!editing ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="label-row">Nome completo</span>
                    <input autoComplete="name" className={profileFieldClass} maxLength={clientActivationContract.InviteClientInput.properties.name.maxLength} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required value={form.name} />
                  </label>
                  <label className="block">
                    <span className="label-row">E-mail</span>
                    <input autoComplete="email" className={profileFieldClass} maxLength={clientActivationContract.InviteClientInput.properties.email.maxLength} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} required type="email" value={form.email} />
                  </label>
                </div>
              ) : null}
              <ClientProfileFields profile={form.profile ?? {}} onChange={(profile) => {
                setForm((current) => ({ ...current, profile }));
                setFormError("");
              }} />
            </fieldset>
          </div>
          <footer className="shrink-0 border-t border-line bg-porcelain px-5 py-3 sm:px-6">
            {formError ? <p className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800" role="alert">{formError}</p> : null}
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn-secondary px-3" disabled={isSaving} onClick={() => dialog.current?.close()} type="button">Cancelar</button>
              <button className="btn-primary px-3 disabled:opacity-60" disabled={isSaving} type="submit">
                {isSaving ? "Salvando…" : editing ? "Salvar dados" : "Cadastrar e enviar convite"}
              </button>
            </div>
          </footer>
        </form>
      </dialog>
    </div>
  );
}
