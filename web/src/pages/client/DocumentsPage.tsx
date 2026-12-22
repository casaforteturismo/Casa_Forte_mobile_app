import { useState } from "react";
import { Download, FileCheck2, FileText, FolderOpen, Search } from "lucide-react";
import { useAuth } from "../../App";
import {
  formatDate,
  formatFileSize,
  getDestinationImage,
  getDocumentLabel,
  isClientVisibleTrip,
} from "../../mock";
import { usePortalData } from "../../data/PortalDataContext";

export default function ClientDocuments() {
  const { auth } = useAuth();
  const { documents: portalDocuments, downloadDocument, trips } = usePortalData();
  const [search, setSearch] = useState("");

  const clientTrips = trips.filter(
    (trip) => (Boolean(auth?.accessToken) || trip.clientId === auth?.clientId) && isClientVisibleTrip(trip)
  );
  const tripIds = clientTrips.map((trip) => trip.tripId);
  const documents = portalDocuments.filter((doc) => {
    const trip = clientTrips.find((candidate) => candidate.tripId === doc.tripId);
    const query = search.trim().toLowerCase();

    if (!tripIds.includes(doc.tripId)) {
      return false;
    }

    if (!query) {
      return true;
    }

    return (
      doc.fileName.toLowerCase().includes(query) ||
      getDocumentLabel(doc.documentType).toLowerCase().includes(query) ||
      (trip?.destination ?? "").toLowerCase().includes(query)
    );
  });
  const availableCount = documents.filter((doc) => doc.status === "AVAILABLE").length;

  return (
    <div className="w-full px-4 py-6 lg:px-8 lg:py-8 xl:px-10 2xl:px-12">
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wide text-muted">Biblioteca</p>
          <h1 className="mt-1 text-3xl font-black text-ink">Documentos</h1>
          <p className="mt-2 text-sm font-semibold text-muted">
            {availableCount} de {documents.length} documentos liberados para consulta.
          </p>
        </div>
        <label className="flex items-center gap-3 rounded-2xl border border-line bg-porcelain px-4 py-3 shadow-card">
          <Search className="h-4 w-4 text-muted" />
          <input
            className="w-56 bg-transparent text-sm font-semibold text-ink outline-none placeholder:text-muted"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Pesquisar documento"
            value={search}
          />
        </label>
      </div>

      {documents.length > 0 ? (
        <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)] 2xl:grid-cols-[340px_minmax(0,1fr)]">
          <aside className="space-y-3">
            <div className="surface p-5">
              <FileCheck2 className="h-7 w-7 text-sea" />
              <p className="mt-4 text-3xl font-black text-ink">{availableCount}</p>
              <p className="mt-1 text-xs font-extrabold uppercase tracking-wide text-muted">
                Arquivos prontos
              </p>
            </div>
            <div className="surface p-5">
              <FolderOpen className="h-7 w-7 text-burgundy" />
              <p className="mt-4 text-3xl font-black text-ink">{clientTrips.length}</p>
              <p className="mt-1 text-xs font-extrabold uppercase tracking-wide text-muted">
                Viagens com pasta
              </p>
            </div>
          </aside>

          <section className="space-y-4">
            {clientTrips.map((trip) => {
              const tripDocuments = documents.filter((doc) => doc.tripId === trip.tripId);

              if (tripDocuments.length === 0) {
                return null;
              }

              return (
                <div key={trip.tripId} className="overflow-hidden rounded-3xl border border-line bg-porcelain shadow-card">
                  <div className="relative h-36">
                    <img
                      alt={trip.destination}
                      className="h-full w-full object-cover"
                      src={getDestinationImage(trip.imageKey)}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-ink/75 to-transparent" />
                    <div className="absolute bottom-4 left-4 right-4">
                      <p className="text-lg font-black text-white">{trip.destination}</p>
                      <p className="mt-1 text-xs font-bold text-white/70">
                        {tripDocuments.length} {tripDocuments.length === 1 ? "documento" : "documentos"}
                      </p>
                    </div>
                  </div>

                  <div className="divide-y divide-line">
                    {tripDocuments.map((doc) => (
                      <div key={doc.documentId} className="flex items-center gap-4 p-4">
                        <span
                          className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl ${
                            doc.status === "AVAILABLE"
                              ? "bg-burgundy/10 text-burgundy"
                              : "bg-muted/10 text-muted"
                          }`}
                        >
                          <FileText className="h-5 w-5" />
                        </span>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-black text-ink">
                            {getDocumentLabel(doc.documentType)}
                          </p>
                          <p className="mt-1 truncate text-xs font-semibold text-muted">
                            {doc.fileName} - {formatFileSize(doc.sizeBytes)}
                          </p>
                          <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-muted">
                            {formatDate(doc.createdAt.slice(0, 10))}
                          </p>
                        </div>

                        {doc.status === "AVAILABLE" ? (
                          <button
                            className="inline-flex items-center gap-2 rounded-xl bg-burgundy px-3 py-2 text-xs font-black text-white transition hover:bg-wine"
                            onClick={() => void downloadDocument(doc, trip)}
                          >
                            <Download className="h-4 w-4" />
                            Baixar
                          </button>
                        ) : (
                          <span className="rounded-full bg-beige px-3 py-1 text-xs font-black text-muted">
                            Pendente
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </section>
        </div>
      ) : (
        <div className="surface p-10 text-center">
          <FileText className="mx-auto h-12 w-12 text-gold" />
          <p className="mt-4 text-base font-black text-ink">Nenhum documento encontrado</p>
          <p className="mt-2 text-sm font-semibold text-muted">
            Ajuste a busca ou aguarde os arquivos da sua viagem ficarem prontos.
          </p>
        </div>
      )}
    </div>
  );
}
