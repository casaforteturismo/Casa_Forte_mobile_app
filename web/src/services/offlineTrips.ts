import type { Trip, TravelDocument } from "../types";
import type { TravelerExperience } from "./generated/office";

export type OfflineTrip = { key: string; userId: string; trip: Trip; documents: TravelDocument[]; experience: TravelerExperience; savedAt: string };
export type OfflinePdf = { documentId: string; name: string; blob: Blob };
const generations = new Map<string, number>();
const connect = () => new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open("casa-forte-offline-v1", 1);
  request.onupgradeneeded = () => { request.result.createObjectStore("trips", { keyPath: "key" }); request.result.createObjectStore("documents", { keyPath: "key" }); };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(new Error("O navegador não permitiu armazenar os arquivos offline."));
});
const readAll = async <T>(name: string) => {
  const db = await connect();
  try { return await new Promise<T[]>((resolve, reject) => { const request = db.transaction(name).objectStore(name).getAll(); request.onsuccess = () => resolve(request.result as T[]); request.onerror = () => reject(request.error); }); }
  finally { db.close(); }
};
export const offlineTrips = {
  generation: (userId: string) => generations.get(userId) ?? 0,
  async save(userId: string, trip: Trip, documents: TravelDocument[], experience: TravelerExperience, files: OfflinePdf[], generation = generations.get(userId) ?? 0) {
    const available = documents.filter((item) => item.status === "AVAILABLE");
    if (files.length !== available.length || new Set(files.map((file) => file.documentId)).size !== files.length || files.some((file) => !available.some((document) => document.documentId === file.documentId) || !file.blob.size)) throw new Error("Salve todos os PDFs disponíveis antes de atualizar a cópia offline.");
    const db = await connect();
    try {
      if ((generations.get(userId) ?? 0) !== generation) throw new Error("A sessão mudou. Entre novamente antes de salvar a viagem.");
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(["trips", "documents"], "readwrite");
        const store = transaction.objectStore("documents");
        const request = store.openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (cursor) { if (cursor.value.userId === userId && cursor.value.tripId === trip.tripId) cursor.delete(); cursor.continue(); return; }
          for (const file of files) store.put({ key: `${userId}:${file.documentId}`, userId, tripId: trip.tripId, name: file.name, blob: file.blob });
          transaction.objectStore("trips").put({ key: `${userId}:${trip.tripId}`, userId, trip, documents, experience, savedAt: new Date().toISOString() } satisfies OfflineTrip);
        };
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(new Error("Não foi possível atualizar a cópia offline. A versão anterior foi preservada."));
        transaction.onerror = () => reject(new Error("Não foi possível salvar os arquivos. Confira o espaço disponível no navegador."));
      });
    } finally { db.close(); }
  },
  async list(userId: string) { return (await readAll<OfflineTrip>("trips")).filter((item) => item.userId === userId); },
  async pdfs(userId: string, tripId: string) { return (await readAll<{ key: string; userId: string; tripId: string; name: string; blob: Blob }>("documents")).filter((item) => item.userId === userId && item.tripId === tripId); },
  async clear(userId: string) {
    generations.set(userId, (generations.get(userId) ?? 0) + 1);
    const db = await connect();
    try { await new Promise<void>((resolve, reject) => { const transaction = db.transaction(["trips", "documents"], "readwrite"); for (const name of ["trips", "documents"]) { const store = transaction.objectStore(name); const request = store.openCursor(); request.onsuccess = () => { const cursor = request.result; if (cursor) { if (cursor.value.userId === userId) cursor.delete(); cursor.continue(); } }; } transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error); }); }
    finally { db.close(); }
  },
};
