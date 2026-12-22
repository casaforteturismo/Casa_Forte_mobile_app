import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn()
}));

vi.mock("@services/api/apiClient", () => ({
  apiClient: {
    get: mocks.get,
    post: mocks.post
  }
}));

const { documentsApi } = await import("./documentsApi");

const document = {
  documentId: "doc_001",
  tripId: "trip_001",
  fileName: "voucher.pdf",
  contentType: "application/pdf",
  sizeBytes: 1234,
  status: "AVAILABLE",
  createdAt: "2026-06-04T12:00:00.000Z",
  updatedAt: "2026-06-04T12:00:00.000Z"
};

describe("documentsApi", () => {
  it("encodes trip and document identifiers as individual URL segments", async () => {
    mocks.get.mockResolvedValue({ data: { data: { documents: [] } } });
    mocks.post.mockResolvedValue({ data: { data: {} } });
    await documentsApi.listForTrip("trip/with space");
    expect(mocks.get).toHaveBeenCalledWith("/trips/trip%2Fwith%20space/documents");
    await documentsApi.createDownloadUrl({ tripId: "trip/one", documentId: "doc?one" });
    expect(mocks.post).toHaveBeenCalledWith("/trips/trip%2Fone/documents/doc%3Fone/download-url", {});
  });
  it("lists documents for a trip", async () => {
    mocks.get.mockResolvedValue({
      data: {
        success: true,
        data: {
          documents: [document]
        }
      }
    });

    await expect(documentsApi.listForTrip("trip_001")).resolves.toEqual([document]);
    expect(mocks.get).toHaveBeenCalledWith("/trips/trip_001/documents");
  });

  it("creates an upload URL for a PDF document", async () => {
    mocks.post.mockResolvedValue({
      data: {
        success: true,
        data: {
          document,
          upload: {
            method: "PUT",
            url: "https://upload.example.com",
            expiresAt: "2026-06-04T12:10:00.000Z",
            headers: {
              "content-type": "application/pdf"
            }
          }
        }
      }
    });

    await expect(
      documentsApi.createUploadUrl({
        tripId: "trip_001",
        fileName: "voucher.pdf",
        contentType: "application/pdf",
        sizeBytes: 1234
      })
    ).resolves.toEqual({
      document,
      upload: {
        method: "PUT",
        url: "https://upload.example.com",
        expiresAt: "2026-06-04T12:10:00.000Z",
        headers: {
          "content-type": "application/pdf"
        }
      }
    });

    expect(mocks.post).toHaveBeenCalledWith("/trips/trip_001/documents/upload-url", {
      fileName: "voucher.pdf",
      contentType: "application/pdf",
      sizeBytes: 1234
    });
  });

  it("creates a download URL for a document", async () => {
    mocks.post.mockResolvedValue({
      data: {
        success: true,
        data: {
          document,
          download: {
            method: "GET",
            url: "https://download.example.com",
            expiresAt: "2026-06-04T12:10:00.000Z"
          }
        }
      }
    });

    await expect(
      documentsApi.createDownloadUrl({
        tripId: "trip_001",
        documentId: "doc_001"
      })
    ).resolves.toEqual({
      document,
      download: {
        method: "GET",
        url: "https://download.example.com",
        expiresAt: "2026-06-04T12:10:00.000Z"
      }
    });

    expect(mocks.post).toHaveBeenCalledWith(
      "/trips/trip_001/documents/doc_001/download-url",
      {}
    );
  });
});
