import { apiClient } from "@services/api/apiClient";
import { env } from "@config/env";
import { demoDocuments } from "@features/demo/demoApi";
import type {
  ApiResponse,
  CreateDocumentDownloadUrlInput,
  CreateDocumentUploadUrlInput,
  SignedUrl,
  TravelDocument
} from "./types";

type ListDocumentsResponse = {
  documents: TravelDocument[];
};

type UploadUrlResponse = {
  document: TravelDocument;
  upload: SignedUrl;
};

type DownloadUrlResponse = {
  document: TravelDocument;
  download: SignedUrl;
};

export const documentsApi = {
  async listForTrip(tripId: string): Promise<TravelDocument[]> {
    const response = await apiClient.get<ApiResponse<ListDocumentsResponse>>(
      `/trips/${encodeURIComponent(tripId)}/documents`
    );

    return response.data.data.documents;
  },

  async createUploadUrl(input: CreateDocumentUploadUrlInput): Promise<UploadUrlResponse> {
    const { tripId, ...payload } = input;
    const response = await apiClient.post<ApiResponse<UploadUrlResponse>>(
      `/trips/${encodeURIComponent(tripId)}/documents/upload-url`,
      payload
    );

    return response.data.data;
  },

  async createDownloadUrl(input: CreateDocumentDownloadUrlInput): Promise<DownloadUrlResponse> {
    if (env.demoMode) {
      const document = demoDocuments.find((item) => item.tripId === input.tripId && item.documentId === input.documentId);
      if (!document) throw new Error("Documento de teste não encontrado.");
      const { createDemoDocumentFile } = await import("@features/demo/demoDocuments");
      const url = await createDemoDocumentFile(document.documentId, document.fileName);
      return { document, download: { method: "GET", url, expiresAt: new Date(Date.now() + 3_600_000).toISOString() } };
    }
    const response = await apiClient.post<ApiResponse<DownloadUrlResponse>>(
      `/trips/${encodeURIComponent(input.tripId)}/documents/${encodeURIComponent(input.documentId)}/download-url`,
      {}
    );

    return response.data.data;
  }
};
