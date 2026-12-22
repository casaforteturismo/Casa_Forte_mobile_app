import { Outlet, NavLink, useNavigate } from "react-router-dom";
import { Bell, FileText, Home, LogOut, MapPin, Menu, Plane, User, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../App";
import brandSymbol from "../assets/brand/casa-forte-symbol.png";
import { openConsultantWhatsApp } from "../utils/browserActions";
import {
  formatDate,
  getStatusLabel,
  getTripCountdownLabel,
  isClientVisibleTrip,
} from "../mock";
import { usePortalData } from "../data/PortalDataContext";
import { useAgency } from "../data/AgencyContext";
import { officeApi } from "../services/officeApi";
import { env } from "../config/env";
import type { InboxNotification } from "../services/generated/office";

const NAV_ITEMS = [
  { to: "/client", label: "Início", icon: Home, end: true },
  { to: "/client/trips", label: "Viagens", icon: MapPin, end: false },
  { to: "/client/documents", label: "Documentos", icon: FileText, end: false },
  { to: "/client/profile", label: "Perfil", icon: User, end: false },
];

export default function ClientLayout() {
  const { auth, logout } = useAuth();
  const { documents, trips } = usePortalData();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>([]);
  const [inbox, setInbox] = useState<InboxNotification[]>([]);
  const { agency } = useAgency();
  useEffect(() => {
    if (!auth?.accessToken || env.authProvider !== "local") return;
    let active = true;
    const refresh = async () => { try { const result = await officeApi.notifications(auth.accessToken!); if (active) { setInbox(result.notifications); setReadNotificationIds(result.notifications.filter((item) => item.readAt).map((item) => item.notificationId)); } } catch { /* Keep the last inbox while reconnecting. */ } };
    void refresh(); const interval = window.setInterval(() => void refresh(), 30_000);
    return () => { active = false; clearInterval(interval); };
  }, [auth?.accessToken]);

  const firstName = auth?.username.split(" ")[0] ?? "Cliente";
  const clientTrips = useMemo(
    () =>
      trips.filter((trip) => (Boolean(auth?.accessToken) || trip.clientId === auth?.clientId) && isClientVisibleTrip(trip)),
    [auth?.clientId, trips]
  );
  const nextTrip =
    clientTrips.find((trip) => trip.status === "IN_PROGRESS") ??
    clientTrips.find((trip) => trip.status === "CONFIRMED") ??
    clientTrips[0];
  const clientTripIds = clientTrips.map((trip) => trip.tripId);
  const availableDocuments = documents.filter(
    (document) => clientTripIds.includes(document.tripId) && document.status === "AVAILABLE"
  );
  const fallbackNotifications = [
    ...(nextTrip
      ? [
          {
            id: `trip-${nextTrip.tripId}-${nextTrip.status}`,
            title: getTripCountdownLabel(nextTrip),
            description: `${nextTrip.destination} - ${formatDate(nextTrip.startDate)}`,
            label: getStatusLabel(nextTrip.status),
            to: `/client/trips/${nextTrip.tripId}`,
          },
        ]
      : []),
    ...(nextTrip?.flightNumber
      ? [
          {
            id: `flight-${nextTrip.tripId}-${nextTrip.flightNumber}`,
            title: `Voo ${nextTrip.flightNumber}`,
            description: `${nextTrip.airline ?? "Companhia aérea"} - ${nextTrip.flightStatus ?? "Status a confirmar"}`,
            label: "Aéreo",
            to: `/client/trips/${nextTrip.tripId}`,
          },
        ]
      : []),
    ...(availableDocuments.length > 0
      ? [
          {
            id: `documents-${availableDocuments.length}`,
            title: "Documentos liberados",
            description: `${availableDocuments.length} ${
              availableDocuments.length === 1 ? "arquivo disponível" : "arquivos disponíveis"
            } para consulta.`,
            label: "Documentos",
            to: "/client/documents",
          },
        ]
      : []),
  ];
  const notifications = env.authProvider === "local" ? inbox.map((item) => ({ id: item.notificationId, title: item.title, description: item.message, label: item.kind === "DOCUMENT" ? "Documento" : item.kind === "POST_SALE" ? "Sua opinião" : "Viagem", to: item.tripId ? `/client/trips/${encodeURIComponent(item.tripId)}` : "/client/trips" })) : fallbackNotifications;
  const hasUnreadNotifications = notifications.some(
    (notification) => !readNotificationIds.includes(notification.id)
  );

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const navClass = (isActive: boolean) =>
    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-extrabold transition ${
      isActive
        ? "bg-burgundy text-white shadow-card"
        : "text-muted hover:bg-white/70 hover:text-ink"
    }`;

  const openNotification = (id: string, to: string) => {
    if (auth?.accessToken && env.authProvider === "local") void officeApi.readNotifications(auth.accessToken, { notificationId: id }).catch(() => {});
    setReadNotificationIds((current) => Array.from(new Set([...current, id])));
    setNotificationsOpen(false);
    navigate(to);
  };

  const markNotificationsAsRead = () => {
    if (auth?.accessToken && env.authProvider === "local") void officeApi.readNotifications(auth.accessToken, { all: true }).catch(() => {});
    setReadNotificationIds(notifications.map((notification) => notification.id));
  };

  return (
    <div className="flex h-screen supports-[height:100dvh]:h-dvh min-h-0 overflow-hidden bg-beige pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <aside className="hidden min-h-0 w-72 flex-shrink-0 flex-col border-r border-line bg-porcelain/92 shadow-card lg:flex">
        <div className="border-b border-line px-6 py-5">
          <button className="flex items-center gap-3 text-left" onClick={() => navigate("/client")}>
            <img alt={agency.companyName} className="h-10 w-12 object-contain" src={agency.logoUrl || brandSymbol} />
            <span>
              <span className="block text-sm font-black leading-none text-ink">Casa Forte</span>
              <span className="mt-1 block text-[11px] font-bold text-muted">Portal de viagem</span>
            </span>
          </button>
        </div>

        <div className="px-5 py-5">
          <div className="rounded-2xl border border-line bg-white p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-burgundy text-lg font-black text-white">
                {firstName.charAt(0)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-ink">{auth?.username}</p>
                <p className="mt-0.5 text-[11px] font-bold text-muted">Cliente Casa Forte</p>
              </div>
            </div>
          </div>
        </div>

        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-4 pb-4">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} className={({ isActive }) => navClass(isActive)} end={end} to={to}>
              {({ isActive }) => (
                <>
                  <Icon className={`h-4 w-4 flex-shrink-0 ${isActive ? "text-gold" : ""}`} />
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-line p-4">
          <button
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-extrabold text-muted transition hover:bg-white/70 hover:text-burgundy"
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4" />
            Sair
          </button>
        </div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain lg:hidden">
          <button
            aria-label="Fechar menu"
            className="absolute inset-0 bg-ink/42 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute bottom-0 left-0 top-0 flex min-h-0 w-72 flex-col overflow-hidden bg-porcelain pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-hero">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-3">
                <img alt="Casa Forte Turismo" className="h-9 w-11 object-contain" src={brandSymbol} />
                <span className="text-sm font-black text-ink">Casa Forte</span>
              </div>
              <button
                aria-label="Fechar menu"
                className="icon-tile h-9 w-9"
                onClick={() => setMobileOpen(false)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-4 py-4">
              {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  className={({ isActive }) => navClass(isActive)}
                  end={end}
                  onClick={() => setMobileOpen(false)}
                  to={to}
                >
                  {({ isActive }) => (
                    <>
                      <Icon className={`h-4 w-4 ${isActive ? "text-gold" : ""}`} />
                      {label}
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
            <div className="border-t border-line p-4">
              <button
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-extrabold text-muted hover:bg-white/70 hover:text-burgundy"
                onClick={handleLogout}
              >
                <LogOut className="h-4 w-4" />
                Sair
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex flex-shrink-0 items-center justify-between border-b border-line bg-porcelain/90 px-4 py-3 backdrop-blur lg:px-8">
          <div className="flex items-center gap-3">
            <button aria-label="Abrir menu" className="icon-tile lg:hidden" onClick={() => setMobileOpen(true)}>
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wide text-muted">Olá, {firstName}</p>
              <p className="text-sm font-black text-ink">Sua central de viagem</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <button
                aria-expanded={notificationsOpen}
                aria-label="Notificações"
                className="icon-tile relative"
                onClick={() => setNotificationsOpen((current) => !current)}
              >
                <Bell className="h-4 w-4" />
                {hasUnreadNotifications ? (
                  <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-coral" />
                ) : null}
              </button>

              {notificationsOpen ? (
                <div className="absolute right-0 top-12 z-40 flex max-h-[calc(100vh-5rem)] supports-[height:100dvh]:max-h-[calc(100dvh-5rem)] w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-line bg-porcelain shadow-hero">
                  <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                    <div>
                      <p className="text-sm font-black text-ink">Notificações</p>
                      <p className="mt-0.5 text-[11px] font-bold text-muted">
                        {notifications.length} {notifications.length === 1 ? "aviso" : "avisos"}
                      </p>
                    </div>
                    {notifications.length > 0 ? (
                      <button
                        className="text-[11px] font-extrabold text-burgundy hover:text-wine"
                        onClick={markNotificationsAsRead}
                      >
                        Marcar lidas
                      </button>
                    ) : null}
                  </div>

                  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
                    {notifications.length > 0 ? (
                      notifications.map((notification) => {
                        const isUnread = !readNotificationIds.includes(notification.id);

                        return (
                          <button
                            key={notification.id}
                            className="flex w-full gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-white"
                            onClick={() => openNotification(notification.id, notification.to)}
                          >
                            <span
                              className={`mt-1 h-2.5 w-2.5 flex-shrink-0 rounded-full ${
                                isUnread ? "bg-coral" : "bg-line"
                              }`}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center justify-between gap-2">
                                <span className="truncate text-sm font-black text-ink">
                                  {notification.title}
                                </span>
                                <span className="rounded-full bg-beige px-2 py-0.5 text-[10px] font-black text-muted">
                                  {notification.label}
                                </span>
                              </span>
                              <span className="mt-1 block text-xs font-semibold leading-5 text-muted">
                                {notification.description}
                              </span>
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <div className="px-4 py-8 text-center">
                        <Bell className="mx-auto h-7 w-7 text-gold" />
                        <p className="mt-3 text-sm font-black text-ink">Nenhuma notificação</p>
                        <p className="mt-1 text-xs font-semibold leading-5 text-muted">
                          Avisos de documentos, voos e viagens aparecerão aqui.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
            <button
              className="hidden items-center gap-2 rounded-xl bg-pine px-3 py-2 text-xs font-extrabold text-white transition hover:bg-sea sm:flex"
              onClick={() =>
                openConsultantWhatsApp(
                  `Olá, sou ${auth?.username ?? "cliente Casa Forte"} e preciso de atendimento.`
                )
              }
            >
              <Plane className="h-4 w-4 text-champagne" />
              Atendimento
            </button>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <Outlet />
        </main>

        <nav className="flex flex-shrink-0 items-center justify-around border-t border-line bg-porcelain shadow-nav lg:hidden">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center gap-1 px-2 py-2.5 text-[10px] font-black transition ${
                  isActive ? "text-burgundy" : "text-muted"
                }`
              }
              end={end}
              to={to}
            >
              {({ isActive }) => (
                <>
                  <Icon className={`h-5 w-5 ${isActive ? "text-burgundy" : "text-muted"}`} />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
