import { useNavigate } from "react-router-dom";
import {
  ChevronRight,
  FileText,
  Headphones,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Luggage,
} from "lucide-react";
import { useAuth } from "../../App";
import { formatDate, getDestinationImage, isClientVisibleTrip } from "../../mock";
import { openConsultantEmail, openConsultantWhatsApp } from "../../utils/browserActions";
import { usePortalData } from "../../data/PortalDataContext";
import { useAgency } from "../../data/AgencyContext";

export default function ClientProfile() {
  const { auth, logout } = useAuth();
  const { documents: portalDocuments, trips: portalTrips } = usePortalData();
  const navigate = useNavigate();
  const { agency } = useAgency();

  const trips = portalTrips.filter(
    (trip) => (Boolean(auth?.accessToken) || trip.clientId === auth?.clientId) && isClientVisibleTrip(trip)
  );
  const tripIds = trips.map((trip) => trip.tripId);
  const documents = portalDocuments.filter((doc) => tripIds.includes(doc.tripId));
  const confirmedTrips = trips.filter(
    (trip) => trip.status === "CONFIRMED" || trip.status === "IN_PROGRESS"
  );
  const nextTrip = confirmedTrips[0] ?? trips[0];

  const firstName = auth?.username.split(" ")[0] ?? "Cliente";

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const userEmail = auth?.email ?? "cliente@casaforte.local";
  const userPhone = "Telefone não informado";

  return (
    <div className="w-full px-4 py-6 lg:px-8 lg:py-8 xl:px-10 2xl:px-12">
      <div className="mb-6">
        <p className="text-xs font-extrabold uppercase tracking-wide text-muted">Conta</p>
        <h1 className="mt-1 text-3xl font-black text-ink">Perfil</h1>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-5">
          <section className="overflow-hidden rounded-3xl border border-line bg-porcelain shadow-card">
            <div className="grid lg:grid-cols-[280px_minmax(0,1fr)]">
              {nextTrip ? (
                <div className="relative min-h-[230px] lg:min-h-full">
                  <img
                    alt={nextTrip.destination}
                    className="absolute inset-0 h-full w-full object-cover"
                    src={getDestinationImage(nextTrip.imageKey)}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-ink/72 via-ink/20 to-transparent lg:bg-gradient-to-r" />
                  <div className="absolute bottom-4 left-4 right-4 text-white">
                    <p className="text-[10px] font-black uppercase tracking-wide text-white/70">
                      Próxima viagem
                    </p>
                    <p className="mt-1 text-lg font-black">{nextTrip.destination}</p>
                    <p className="mt-1 text-xs font-bold text-white/75">
                      {formatDate(nextTrip.startDate)}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="relative min-h-[180px] bg-champagne/50" />
              )}

              <div className="p-5 lg:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-center gap-4">
                    <div className="flex h-20 w-20 flex-shrink-0 items-center justify-center rounded-3xl bg-burgundy text-3xl font-black text-white shadow-card">
                      {firstName.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-2xl font-black leading-tight text-ink">{auth?.username}</h2>
                      <p className="mt-1 text-sm font-semibold text-muted">
                        Cliente Casa Forte Turismo
                      </p>
                      <div className="mt-3 flex flex-col gap-1.5 text-xs font-bold text-muted sm:flex-row sm:flex-wrap sm:gap-x-4">
                        <span className="inline-flex items-center gap-1.5">
                          <Mail className="h-3.5 w-3.5 text-gold" />
                          {userEmail}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 text-gold" />
                          {userPhone}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-pine px-4 py-3 text-sm font-extrabold text-white transition hover:bg-sea"
                    onClick={() => navigate("/client/documents")}
                  >
                    <FileText className="h-4 w-4 text-champagne" />
                    Meus documentos
                  </button>
                </div>

                <div className="mt-6 grid gap-3 sm:grid-cols-3">
                  <Metric icon={Luggage} label="Viagens" value={trips.length.toString()} />
                  <Metric
                    icon={ShieldCheck}
                    label="Confirmadas"
                    value={confirmedTrips.length.toString()}
                  />
                  <Metric icon={FileText} label="Documentos" value={documents.length.toString()} />
                </div>
              </div>
            </div>
          </section>

          <section className="surface p-4 lg:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-ink">Atalhos</h2>
                <p className="mt-1 text-xs font-bold text-muted">
                  Ações rápidas para sua viagem.
                </p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <QuickLink
                icon={MapPin}
                label="Minhas viagens"
                onClick={() => navigate("/client/trips")}
                value={nextTrip ? `Próxima: ${formatDate(nextTrip.startDate)}` : "Nenhuma viagem"}
              />
              <QuickLink
                icon={FileText}
                label="Documentos"
                onClick={() => navigate("/client/documents")}
                value={`${documents.length} arquivos no portal`}
              />
              <QuickLink
                icon={Headphones}
                label="Atendimento"
                onClick={() =>
                  openConsultantWhatsApp(
                    `Olá, sou ${auth?.username ?? "cliente Casa Forte"} e preciso de atendimento.`
                  )
                }
                value="Consultor dedicado"
              />
              <QuickLink
                icon={ShieldCheck}
                label="Preferências"
                onClick={() =>
                  window.alert(
                    "Preferências de viagem em breve: assentos, hospedagem, alimentação e contatos de emergência."
                  )
                }
                value="Perfil de viagem"
              />
            </div>
          </section>
        </div>

        <aside className="space-y-5">
          <section className="rounded-3xl bg-pine p-5 text-white shadow-card">
            <div className="flex items-start gap-3">
              <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-white/10 text-champagne">
                <MessageCircle className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-black leading-tight">{agency.supportName}</h2>
                <p className="mt-1 text-sm font-semibold text-white/70">Consultor Casa Forte</p>
              </div>
            </div>

            <div className="mt-5 space-y-3">
              <ContactLine icon={Mail} value="george.lira@casaforteturismo.com.br" />
              <ContactLine icon={Phone} value="(81) 99965-7567" />
            </div>

            <button
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-extrabold text-pine transition hover:bg-champagne"
              onClick={() =>
                openConsultantWhatsApp(
                  `Olá, sou ${auth?.username ?? "cliente Casa Forte"} e quero falar com o atendimento.`
                )
              }
            >
              <MessageCircle className="h-4 w-4" />
              Chamar consultor
            </button>
          </section>

          <section className="surface p-5">
            <div className="flex items-start gap-3">
              <span className="icon-tile">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-lg font-black text-ink">Segurança</h2>
                <p className="mt-2 text-sm font-semibold leading-6 text-muted">
                  Seus documentos ficam acessíveis apenas no ambiente autenticado do portal.
                </p>
                <button
                  className="mt-4 text-xs font-extrabold text-burgundy hover:text-wine"
                  onClick={() =>
                    openConsultantEmail(
                      "Dúvida sobre segurança do portal",
                      `Olá, sou ${auth?.username ?? "cliente Casa Forte"} e tenho uma dúvida sobre segurança do portal.`
                    )
                  }
                >
                  Falar por e-mail
                </button>
              </div>
            </div>
          </section>

          <button
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-burgundy px-4 py-3 text-sm font-extrabold text-white transition hover:bg-wine"
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4" />
            Sair da conta
          </button>
        </aside>
      </div>
    </div>
  );
}

const Metric = ({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
}) => (
  <div className="rounded-2xl bg-white/75 p-4">
    <Icon className="h-5 w-5 text-gold" />
    <p className="mt-3 text-2xl font-black text-burgundy">{value}</p>
    <p className="mt-1 text-[10px] font-black uppercase tracking-wide text-muted">{label}</p>
  </div>
);

const QuickLink = ({
  icon: Icon,
  label,
  onClick,
  value,
}: {
  icon: React.ElementType;
  label: string;
  onClick: () => void;
  value: string;
}) => (
  <button
    className="flex min-h-[74px] items-center gap-3 rounded-2xl border border-line bg-white/75 p-3.5 text-left transition hover:bg-white hover:shadow-card"
    onClick={onClick}
  >
    <span className="icon-tile shrink-0">
      <Icon className="h-5 w-5" />
    </span>
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-black text-ink">{label}</span>
      <span className="mt-1 block truncate text-xs font-semibold text-muted">{value}</span>
    </span>
    <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
  </button>
);

const ContactLine = ({ icon: Icon, value }: { icon: React.ElementType; value: string }) => (
  <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-3 py-3">
    <Icon className="h-4 w-4 flex-shrink-0 text-champagne" />
    <span className="min-w-0 truncate text-xs font-bold text-white/80">{value}</span>
  </div>
);
