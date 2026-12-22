import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { env } from "@config/env";
import { documentsApi } from "@features/documents/documentsApi";
import type { TravelDocument } from "@features/documents/types";
import type { Trip } from "./types";
import type { TravelerExperience } from "./officeContract";

export type OfflineTravel = { trip: Trip; documents: TravelDocument[]; experience: TravelerExperience; savedAt: string; files: Array<{ documentId: string; name: string; uri: string }> };
const key = (scope: string) => `casa-forte-offline:${env.apiBaseUrl}:${scope}`;
const generations = new Map<string, number>();
const writes = new Map<string, Promise<unknown>>();
const serialized = <T>(scope: string, work: () => Promise<T>): Promise<T> => {
  const storageKey = key(scope);
  const next = (writes.get(storageKey) ?? Promise.resolve()).catch(() => {}).then(work);
  writes.set(storageKey, next);
  void next.finally(() => { if (writes.get(storageKey) === next) writes.delete(storageKey); }).catch(() => {});
  return next;
};
const folder = () => { if (!FileSystem.documentDirectory) throw new Error("O armazenamento local não está disponível neste dispositivo."); return `${FileSystem.documentDirectory}casa-forte-offline/`; };
const removeFile = (uri: string) => uri.startsWith(folder()) ? FileSystem.deleteAsync(uri, { idempotent: true }) : Promise.resolve();
export const permissionFailure = (error: unknown) => {
  if (!error || typeof error !== "object") return false;
  const response = (error as { response?: { status?: number } }).response;
  return response?.status === 401 || response?.status === 403 || response?.status === 404;
};
export const offlineTravel = {
  async list(scope: string): Promise<OfflineTravel[]> {
    if (!scope) return [];
    const raw = await AsyncStorage.getItem(key(scope));
    try { const values = raw ? JSON.parse(raw) : []; return Array.isArray(values) ? values : []; } catch { return []; }
  },
  async save(scope: string, trip: Trip, documents: TravelDocument[], experience: TravelerExperience) {
    if (Platform.OS === "web") throw new Error("Use o portal web para salvar documentos offline no navegador.");
    if (!scope) throw new Error("Entre novamente antes de salvar a viagem.");
    const generation = generations.get(scope) ?? 0;
    const files: OfflineTravel["files"] = [];
    try {
      await FileSystem.makeDirectoryAsync(folder(), { intermediates: true });
      for (const document of documents.filter((item) => item.status === "AVAILABLE")) {
        const result = await documentsApi.createDownloadUrl({ tripId: trip.tripId, documentId: document.documentId });
        const uri = `${folder()}${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`;
        files.push({ documentId: document.documentId, name: document.fileName, uri });
        if (env.demoMode && result.download.url.startsWith(folder())) {
          await FileSystem.copyAsync({ from: result.download.url, to: uri });
        } else {
          const download = await FileSystem.downloadAsync(result.download.url, uri);
          if (download.status !== 200) throw new Error("Não foi possível salvar um dos documentos. Confira a conexão.");
        }
      }
      return await serialized(scope, async () => {
        const stored = await offlineTravel.list(scope);
        if ((generations.get(scope) ?? 0) !== generation) throw new Error("A sessão mudou durante o salvamento. Entre novamente para continuar.");
        const previous = stored.find((item) => item.trip.tripId === trip.tripId);
        const record: OfflineTravel = { trip, documents, experience, files, savedAt: new Date().toISOString() };
        await AsyncStorage.setItem(key(scope), JSON.stringify([...stored.filter((item) => item.trip.tripId !== trip.tripId), record]));
        if (previous) await Promise.all(previous.files.map((file) => removeFile(file.uri).catch(() => {})));
        return record;
      });
    } catch (error) { await Promise.all(files.map((file) => removeFile(file.uri).catch(() => {}))); throw error; }
  },
  async open(uri: string) {
    if (!uri.startsWith(folder()) || !(await FileSystem.getInfoAsync(uri)).exists) throw new Error("O arquivo salvo não está disponível. Salve novamente enquanto estiver conectado.");
    if (!(await Sharing.isAvailableAsync())) throw new Error("Este dispositivo não disponibilizou um leitor de arquivos. Abra o documento enquanto estiver conectado.");
    await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Abrir ou salvar PDF da viagem" });
  },
  async clear(scope: string) {
    generations.set(scope, (generations.get(scope) ?? 0) + 1);
    await serialized(scope, async () => {
      const records = await offlineTravel.list(scope);
      await AsyncStorage.removeItem(key(scope));
      await Promise.all(records.flatMap((record) => record.files).map((file) => removeFile(file.uri).catch(() => {})));
    });
  },
};
