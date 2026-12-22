import { useNavigate } from "react-router-dom";
import {
  CalendarDays,
  Car,
  ChevronRight,
  FileText,
  Headphones,
  Heart,
  Hotel,
  MessageCircle,
  Plane,
  Shield,
  Sparkles,
} from "lucide-react";
import { useAuth } from "../../App";
import {
  formatPeriod,
  getDestinationAccent,
  getDestinationImage,
  getDurationDays,
  getStatusColors,
  getStatusLabel,
  getTripCountdownLabel,
  getTripProgress,
  isClientVisibleTrip,
} from "../../mock";
import { openConsultantWhatsApp } from "../../utils/browserActions";
import { usePortalData } from "../../data/PortalDataContext";

const SERVICE_ITEMS = [
  { key: "air", label: "Aéreo", icon: Plane, color: "text-sea bg-sea/10" },
  { key: "hotel", label: "Hotel", icon: Hotel, color: "text-burgundy bg-burgundy/10" },
  { key: "transfer", label: "Transfer", icon: Car, color: "text-pine bg-pine/10" },
  { key: "insurance", label: "Seguro", icon: Shield, color: "text-coral bg-coral/10" },
  { key: "documents", label: "Documentos", icon: FileText, color: "text-amber-700 bg-amber-100" },
  { key: "itinerary", label: "Roteiro", icon: Heart, color: "text-rose-700 bg-rose-100" },
  { key: "support", label: "Atendimento", icon: Headphones, color: "text-pine bg-champagne/50" },
];

export default function ClientHome() {
  const { auth } = useAuth();
  const { documents, trips } = usePortalData();
  const navigate = useNavigate();

  const clientTrips = trips.filter(
    (trip) => (Boolean(auth?.accessToken) || trip.clientId === auth?.clientId) && isClientVisibleTrip(trip)
  );
  const nextTrip =
    clientTrips.find((trip) => trip.status === "IN_PROGRESS") ??
    clientTrips.find((trip) => trip.status === "CONFIRMED") ??
    clientTrips[0];
  const tripIds = clientTrips.map((trip) => trip.tripId);
  const clientDocuments = documents.filter((doc) => tripIds.includes(doc.tripId));
  const availableDocuments = clientDocuments.filter((doc) => doc.status === "AVAILABLE");

  const firstName = auth?.username.split(" ")[0] ?? "Cliente";
  const days = nextTrip ? getDurationDays(nextTrip) : 0;
  const progress = nextTrip ? getTripProgress(nextTrip) : 0;
  const countdown = nextTrip ? getTripCountdownLabel(nextTrip) : "Viagem em planejamento";

  const handleService = (key: string) => {
    if (key === "documents") {
      navigate("/client/documents");
      return;
    }

    if (key === "support") {
      navigate("/client/profile");
      return;
    }

    if (key === "itinerary") {
      navigate(nextTrip ? `/client/trips/${nextTrip.tripId}/itinerary` : "/client/trips");
      return;
    }

    navigate(nextTrip ? `/client/trips/${nextTrip.tripId}` : "/client/trips");
  };

  return (
    <div className="w-full px-4 py-6 lg:px-8 lg:py-8 xl:px-10 2xl:px-12">
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wide text-muted">
            Bem-vindo de volta
          </p>
          <h1 className="mt-1 text-3xl font-black text-ink">Olá, {firstName}</h1>
          <p className="mt-2 max-w-xl text-sm font-semibold leading-6 text-muted">
            Seus detalhes de viagem estão reunidos em uma área clara para consultar antes,
            durante e depois do embarque.
          </p>
        </div>
        <button
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-pine px-4 py-3 text-sm font-extrabold text-white shadow-card transition hover:bg-sea"
          onClick={() =>
            openConsultantWhatsApp(`Olá, sou ${firstName} e preciso falar com meu consultor.`)
          }
        >
          <MessageCircle className="h-4 w-4 text-champagne" />
          Falar com consultor
        </button>
      </div>

      {nextTrip ? (
        <section className="grid gap-4 lg:grid-cols-[minmax(0,1.75fr)_minmax(280px,0.8fr)] 2xl:grid-cols-[minmax(0,1fr)_384px]">
          <button
            className="group relative min-h-[390px] overflow-hidden rounded-3xl text-left shadow-hero"
            onClick={() => navigate(`/client/trips/${nextTrip.tripId}`)}
          >
            <img
              alt={nextTrip.destination}
              className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
              src={getDestinationImage(nextTrip.imageKey)}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-ink/86 via-ink/28 to-ink/12" />
            <div className="relative flex min-h-[390px] flex-col justify-between p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <span className={`status-badge ${getStatusColors(nextTrip.status)}`}>
                  {getStatusLabel(nextTrip.status)}
                </span>
                <span className="rounded-2xl bg-white/88 px-4 py-3 text-center shadow-card backdrop-blur">
                  <span className="block text-2xl font-black leading-none text-burgundy">{days}</span>
                  <span className="mt-1 block text-[10px] font-black uppercase tracking-wide text-muted">
                    dias
                  </span>
                </span>
              </div>

              <div className="max-w-xl text-white">
                <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-white/14 px-3 py-1 text-xs font-extrabold text-champagne backdrop-blur">
                  <Sparkles className="h-3.5 w-3.5" />
                  {countdown}
                </p>
                <h2 className="text-4xl font-black leading-tight sm:text-5xl">
                  {nextTrip.destination}
                </h2>
                <p className="mt-2 text-sm font-bold text-white/80">{formatPeriod(nextTrip)}</p>
                <div className="mt-5 max-w-md rounded-2xl bg-white/14 p-3 backdrop-blur">
                  <div className="flex items-center justify-between text-xs font-extrabold text-white/80">
                    <span>Progresso da jornada</span>
                    <span>{progress}%</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/20">
                    <div className="h-full rounded-full bg-champagne" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              </div>
            </div>
          </button>

          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
            <div className="surface p-5">
              <div className="icon-tile">
                <CalendarDays className="h-5 w-5" />
              </div>
              <p className="mt-4 text-2xl font-black text-ink">{clientTrips.length}</p>
              <p className="mt-1 text-xs font-extrabold uppercase tracking-wide text-muted">
                Viagens no portal
              </p>
            </div>
            <div className="surface p-5">
              <div className="icon-tile text-sea">
                <FileText className="h-5 w-5" />
              </div>
              <p className="mt-4 text-2xl font-black text-ink">
                {availableDocuments.length}/{clientDocuments.length}
              </p>
              <p className="mt-1 text-xs font-extrabold uppercase tracking-wide text-muted">
                Documentos liberados
              </p>
            </div>
            <div className="surface p-5">
              <div className="icon-tile text-coral">
                <Headphones className="h-5 w-5" />
              </div>
              <p className="mt-4 text-2xl font-black text-ink">24h</p>
              <p className="mt-1 text-xs font-extrabold uppercase tracking-wide text-muted">
                Suporte em viagem
              </p>
            </div>
          </div>
        </section>
      ) : null}

      <section className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_384px]">
        <div className="surface p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-ink">Serviços da viagem</h2>
              <p className="mt-1 text-xs font-bold text-muted">Acesse rapidamente o que precisa.</p>
            </div>
            <button
              className="hidden items-center gap-1 text-xs font-extrabold text-burgundy hover:text-wine sm:flex"
              onClick={() => navigate("/client/trips")}
            >
              Ver tudo
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-7">
            {SERVICE_ITEMS.map(({ key, label, icon: Icon, color }) => (
              <button
                key={key}
                className="group flex min-h-[112px] flex-col items-center justify-between rounded-2xl border border-line bg-white/80 p-3 text-center transition hover:-translate-y-0.5 hover:bg-white hover:shadow-card active:scale-[0.99]"
                onClick={() => handleService(key)}
              >
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${color}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <span className="max-w-full text-xs font-black leading-tight text-ink">{label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-3xl bg-pine p-5 text-white shadow-card">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-white/10 text-champagne">
              <MessageCircle className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-black">Atendimento Casa Forte</h2>
              <p className="mt-2 text-sm font-semibold leading-6 text-white/70">
                Seu consultor acompanha reservas, documentos e ajustes de última hora.
              </p>
              <button
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold text-pine transition hover:bg-champagne"
                onClick={() =>
                  openConsultantWhatsApp(
                    `Olá, preciso de atendimento sobre minha viagem ${nextTrip?.destination ?? "Casa Forte"}.`
                  )
                }
              >
                Abrir atendimento
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {clientTrips.length > 1 ? (
        <section className="mt-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-lg font-black text-ink">Próximas viagens</h2>
            <button
              className="inline-flex items-center gap-1 text-xs font-extrabold text-burgundy hover:text-wine"
              onClick={() => navigate("/client/trips")}
            >
              Ver todas
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {clientTrips.slice(0, 3).map((trip) => (
              <button
                key={trip.tripId}
                className="group overflow-hidden rounded-2xl border border-line bg-porcelain text-left shadow-card transition hover:-translate-y-0.5 hover:shadow-hero active:scale-[0.99]"
                onClick={() => navigate(`/client/trips/${trip.tripId}`)}
              >
                <div className="relative h-32">
                  <img
                    alt={trip.destination}
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                    src={getDestinationImage(trip.imageKey)}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-ink/60 to-transparent" />
                  <span className={`absolute left-3 top-3 h-2.5 w-2.5 rounded-full ${getDestinationAccent(trip.imageKey)}`} />
                </div>
                <div className="p-4">
                  <p className="truncate text-base font-black text-ink">{trip.destination}</p>
                  <p className="mt-1 text-xs font-bold text-muted">{formatPeriod(trip)}</p>
                  <div className="mt-3 flex items-center justify-between">
                    <span className={`status-badge ${getStatusColors(trip.status)}`}>
                      {getStatusLabel(trip.status)}
                    </span>
                    <ChevronRight className="h-4 w-4 text-muted" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
