import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiClient } from "@services/api/apiClient";
import { env } from "@config/env";
import type { PublishedAgency } from "./officeContract";

const storageKey = `casa-forte-agency:${env.apiBaseUrl}`;
let current: PublishedAgency = { version: 1, companyName: "Casa Forte Turismo", portalName: "Portal Casa Forte", registrationNumber: "", logoUrl: "", primaryColor: "#4D0C0B", secondaryColor: "#BBA374", supportName: "Equipe Casa Forte", supportEmail: "", supportPhone: "", whatsappNumber: env.supportWhatsAppPhone, privacyUrl: "", about: "", itineraryIntroduction: "", satisfactionIntroduction: "", defaultDocumentStatus: "AVAILABLE", requireDocumentReview: false };
export const agencyService = {
  get: () => current,
  async load() {
    if (env.authProvider !== "local") return current;
    try {
      const response = await apiClient.get<{ data: PublishedAgency }>("/agency");
      if (response.data.data?.companyName) { current = response.data.data; await AsyncStorage.setItem(storageKey, JSON.stringify(current)); }
    } catch {
      const saved = await AsyncStorage.getItem(storageKey).catch(() => null);
      if (saved) { try { const data = JSON.parse(saved) as PublishedAgency; if (data.companyName) current = data; } catch { /* Keep the last valid agency identity. */ } }
    }
    return current;
  },
};
