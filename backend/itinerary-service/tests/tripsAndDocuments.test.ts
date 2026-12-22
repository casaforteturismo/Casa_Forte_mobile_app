import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../src/shared/config.js";

const mocks = vi.hoisted(() => {
  process.env.TABLE_NAME = "TravelPlatformTable";
  process.env.DOCUMENTS_BUCKET_NAME = "documents";
  process.env.USER_POOL_ID = "us-east-1_testpool";
  process.env.USER_POOL_CLIENT_ID = "test-client";
  process.env.AWS_REGION = "us-east-1";

  return {
    authenticate: vi.fn(),
    createPresignedPost: vi.fn(),
    dynamoSend: vi.fn(),
    getSignedUrl: vi.fn(),
    s3Send: vi.fn()
  };
});

vi.mock("../src/auth/cognitoAuth.js", () => ({
  authenticate: mocks.authenticate,
  hasRole: (user: { roles: string[] }, role: string) => user.roles.includes(role)
}));

vi.mock("../src/data/dynamo.js", () => ({
  dynamo: {
    send: mocks.dynamoSend
  }
}));

vi.mock("../src/data/s3.js", () => ({
  s3: {
    send: mocks.s3Send
  }
}));

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: mocks.getSignedUrl
}));

vi.mock("@aws-sdk/s3-presigned-post", () => ({
  createPresignedPost: mocks.createPresignedPost
}));

const { handler: listTrips } = await import("../src/handlers/listTrips.js");
const { handler: upsertTrip } = await import("../src/handlers/upsertTrip.js");
const { handler: listTripDocuments } = await import("../src/handlers/listTripDocuments.js");
const { handler: createDocumentUploadUrl } = await import(
  "../src/handlers/createDocumentUploadUrl.js"
);
const { handler: createDocumentDownloadUrl } = await import(
  "../src/handlers/createDocumentDownloadUrl.js"
);
const { handler: updateDocumentStatus } = await import(
  "../src/handlers/updateDocumentStatus.js"
);
const { handler: deleteTripDocument } = await import("../src/handlers/deleteTripDocument.js");

const baseEvent = (
  options: {
    body?: unknown;
    pathParameters?: Record<string, string>;
    queryStringParameters?: Record<string, string>;
  } = {}
): APIGatewayProxyEventV2 =>
  ({
    version: "2.0",
    routeKey: "GET /test",
    rawPath: "/test",
    rawQueryString: "",
    headers: {
      authorization: "Bearer valid-token"
    },
    requestContext: {
      accountId: "local",
      apiId: "local",
      domainName: "localhost",
      domainPrefix: "local",
      requestId: "req_123",
      routeKey: "GET /test",
      stage: "$default",
      time: "04/Jun/2026:12:00:00 +0000",
      timeEpoch: 1,
      http: {
        method: "GET",
        path: "/test",
        protocol: "HTTP/1.1",
        sourceIp: "127.0.0.1",
        userAgent: "vitest"
      }
    },
    pathParameters: options.pathParameters,
    queryStringParameters: options.queryStringParameters,
    isBase64Encoded: false,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  }) as APIGatewayProxyEventV2;

const trip = {
  PK: "TRIP#trip_001",
  SK: "META",
  entityType: "Trip",
  tripId: "trip_001",
  clientId: "client_001",
  sellerId: "seller_001",
  status: "CONFIRMED",
  destination: "Paris",
  startDate: "2026-09-10",
  endDate: "2026-09-18"
};

const document = {
  PK: "TRIP#trip_001",
  SK: "DOC#doc_001",
  entityType: "Document",
  documentId: "doc_001",
  tripId: "trip_001",
  fileName: "voucher.pdf",
  s3Bucket: "documents",
  s3Key: "tenants/casa-forte/trips/trip_001/documents/doc_001.pdf",
  contentType: "application/pdf",
  sizeBytes: 1234,
  status: "AVAILABLE",
  createdByUserId: "seller_001",
  createdAt: "2026-06-04T12:00:00.000Z",
  updatedAt: "2026-06-04T12:00:00.000Z",
  GSI1PK: "USER#client_001",
  GSI1SK: "DOCUMENT#2026-06-04T12:00:00.000Z#doc_001"
};

describe("trip and document handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    config.requireDocumentReview = false;
    mocks.authenticate.mockResolvedValue({
      userId: "client_001",
      roles: ["CLIENT"],
      rawClaims: {}
    });
    mocks.getSignedUrl.mockResolvedValue("https://signed.example.com");
    mocks.createPresignedPost.mockResolvedValue({
      url: "https://documents.s3.example.com",
      fields: {
        key: "tenants/casa-forte/trips/trip_001/documents/doc_001.pdf",
        Policy: "signed-policy"
      }
    });
    mocks.s3Send.mockResolvedValue({});
    mocks.dynamoSend.mockImplementation(async (command: { constructor: { name: string } }) => {
      if (command.constructor.name === "GetCommand") {
        return { Item: trip };
      }

      if (command.constructor.name === "QueryCommand") {
        return { Items: [trip] };
      }

      if (command.constructor.name === "ScanCommand") {
        return { Items: [trip] };
      }

      if (command.constructor.name === "TransactWriteCommand") {
        return {};
      }

      if (command.constructor.name === "PutCommand") {
        return {};
      }

      if (command.constructor.name === "DeleteCommand") {
        return {};
      }

      throw new Error(`Unexpected command ${command.constructor.name}`);
    });
  });

  it("lists client trips through the user GSI", async () => {
    const response = await listTrips(baseEvent({ queryStringParameters: { limit: "10" } }));
    const body = JSON.parse(response.body ?? "{}");
    const queryCall = mocks.dynamoSend.mock.calls.find(
      ([command]) => command.constructor.name === "QueryCommand"
    );

    expect(response.statusCode).toBe(200);
    expect(body.data.trips).toEqual([
      expect.objectContaining({
        tripId: "trip_001",
        destination: "Paris",
        status: "CONFIRMED"
      })
    ]);
    expect(queryCall?.[0].input.IndexName).toBe("GSI1");
    expect(queryCall?.[0].input.ExpressionAttributeValues[":userPk"]).toBe("USER#client_001");
  });

  it("returns a scoped cursor for the next page of trips", async () => {
    const key = {
      PK: "TRIP#trip_001",
      SK: "META",
      GSI1PK: "USER#client_001",
      GSI1SK: "TRIP#2026-09-10#trip_001"
    };
    mocks.dynamoSend.mockResolvedValue({ Items: [trip], LastEvaluatedKey: key });

    const firstResponse = await listTrips(baseEvent({ queryStringParameters: { limit: "1" } }));
    const firstBody = JSON.parse(firstResponse.body ?? "{}");
    const nextToken = firstBody.data.nextToken as string;

    expect(firstResponse.statusCode).toBe(200);
    expect(nextToken).toBeTruthy();

    mocks.dynamoSend.mockResolvedValue({ Items: [trip] });
    const secondResponse = await listTrips(
      baseEvent({ queryStringParameters: { limit: "1", nextToken } })
    );
    const secondQuery = mocks.dynamoSend.mock.calls.at(-1)?.[0];

    expect(secondResponse.statusCode).toBe(200);
    expect(secondQuery?.input.ExclusiveStartKey).toEqual(key);
  });

  it("lists documents only after validating trip access", async () => {
    mocks.dynamoSend.mockImplementation(async (command: { constructor: { name: string } }) => {
      if (command.constructor.name === "GetCommand") {
        return { Item: trip };
      }

      if (command.constructor.name === "QueryCommand") {
        return { Items: [document] };
      }

      throw new Error(`Unexpected command ${command.constructor.name}`);
    });

    const response = await listTripDocuments(
      baseEvent({ pathParameters: { tripId: "trip_001" } })
    );
    const body = JSON.parse(response.body ?? "{}");

    expect(response.statusCode).toBe(200);
    expect(body.data.documents).toEqual([
      expect.objectContaining({
        documentId: "doc_001",
        fileName: "voucher.pdf"
      })
    ]);
  });

  it("denies a client access to another client's trip documents", async () => {
    mocks.authenticate.mockResolvedValue({
      userId: "client_002",
      roles: ["CLIENT"],
      rawClaims: {}
    });
    mocks.dynamoSend.mockImplementation(async (command: { constructor: { name: string } }) => {
      if (command.constructor.name === "GetCommand") {
        return { Item: trip };
      }

      throw new Error(`Unexpected command ${command.constructor.name}`);
    });

    const response = await listTripDocuments(
      baseEvent({ pathParameters: { tripId: "trip_001" } })
    );
    const body = JSON.parse(response.body ?? "{}");

    expect(response.statusCode).toBe(403);
    expect(body.error.message).toBe("User is not allowed to access this trip");
    expect(mocks.dynamoSend.mock.calls.some(
      ([command]) => command.constructor.name === "QueryCommand"
    )).toBe(false);
  });

  it("creates a trip for an admin in the shared table", async () => {
    mocks.authenticate.mockResolvedValue({
      userId: "admin_001",
      roles: ["ADMIN"],
      rawClaims: {}
    });

    const response = await upsertTrip(
      baseEvent({
        body: {
          title: "Paris 2026",
          destination: "Paris",
          startDate: "2026-09-10",
          endDate: "2026-09-18",
          routeLegs: [
            { legId: "ida", origin: "Recife", destination: "Paris", date: "2026-09-10", time: "18:30", transport: "FLIGHT", latitude: 48.7262, longitude: 2.3652, originLatitude: -8.0585, originLongitude: -34.8848 },
            { legId: "trem", origin: "Paris", destination: "Lyon", date: "2026-09-12", transport: "TRAIN", latitude: 45.7606, longitude: 4.859 }
          ],
          status: "CONFIRMED",
          clientId: "client_001",
          clientName: "Cliente Teste",
          sellerId: "seller_001"
        }
      })
    );
    const body = JSON.parse(response.body ?? "{}");
    const putCall = mocks.dynamoSend.mock.calls.find(
      ([command]) => command.constructor.name === "PutCommand"
    );

    expect(response.statusCode).toBe(201);
    expect(body.data.trip).toEqual(
      expect.objectContaining({
        destination: "Paris",
        status: "CONFIRMED",
        clientId: "client_001",
        sellerId: "seller_001"
      })
    );
    expect(putCall?.[0].input.Item.GSI1PK).toBe("USER#client_001");
    expect(putCall?.[0].input.Item.GSI2PK).toBe("SELLER#seller_001");
    expect(putCall?.[0].input.Item.routeLegs.map(({ legId }: { legId: string }) => legId)).toEqual(["ida", "trem"]);
    expect(body.data.trip.routeLegs).toEqual(putCall?.[0].input.Item.routeLegs);
    expect(body.data.trip.routeLegs[0]).toMatchObject({ originLatitude: -8.0585, originLongitude: -34.8848 });
  });

  it("retains route legs on older trip requests and rejects a stale route edit", async () => {
    const updatedAt = "2026-09-05T11:00:00.000Z";
    const routeLegs = [{ legId: "ida", origin: "Recife", destination: "Paris", transport: "FLIGHT" }];
    mocks.authenticate.mockResolvedValue({ userId: "admin_001", roles: ["ADMIN"], rawClaims: {} });
    mocks.dynamoSend.mockResolvedValueOnce({ Item: { ...trip, routeLegs, updatedAt } });

    const keepRoute = {
      tripId: trip.tripId, clientId: trip.clientId, title: "Paris 2026", destination: trip.destination,
      startDate: trip.startDate, endDate: trip.endDate, status: "COMPLETED"
    };
    const response = await upsertTrip(baseEvent({ body: { ...keepRoute, routeLegs } }));
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body ?? "{}").data.trip.routeLegs).toEqual(routeLegs);
    expect(mocks.dynamoSend.mock.calls.at(-1)?.[0].input).toMatchObject({
      ConditionExpression: "updatedAt = :updatedAt",
      ExpressionAttributeValues: { ":updatedAt": updatedAt }
    });

    mocks.dynamoSend.mockClear();
    mocks.dynamoSend.mockResolvedValueOnce({ Item: { ...trip, routeLegs, updatedAt } });
    const stale = await upsertTrip(baseEvent({ body: { ...keepRoute, routeLegs: [], expectedUpdatedAt: "2026-09-01T11:00:00.000Z" } }));
    expect(stale.statusCode).toBe(409);
    expect(mocks.dynamoSend).toHaveBeenCalledTimes(1);

    mocks.dynamoSend.mockResolvedValueOnce({ Item: { ...trip, routeLegs, updatedAt } });
    const renamed = await upsertTrip(baseEvent({
      body: { ...keepRoute, routeLegs: [{ ...routeLegs[0], destination: "Versalhes" }] }
    }));
    expect(renamed.statusCode).toBe(400);
    expect(JSON.parse(renamed.body ?? "{}").error.message).toContain("latitude e a longitude");
  });

  it("forces seller-owned trips to the authenticated seller", async () => {
    mocks.authenticate.mockResolvedValue({
      userId: "seller_001",
      roles: ["SELLER"],
      rawClaims: {}
    });

    const response = await upsertTrip(
      baseEvent({
        body: {
          title: "Lisboa 2026",
          origin: " Recife ",
          destination: "Lisboa",
          startDate: "2026-10-10",
          endDate: "2026-10-18",
          status: "DRAFT",
          clientId: "client_001"
        }
      })
    );
    const putCall = mocks.dynamoSend.mock.calls.find(
      ([command]) => command.constructor.name === "PutCommand"
    );

    expect(response.statusCode).toBe(201);
    expect(putCall?.[0].input.Item.sellerId).toBe("seller_001");
    expect(putCall?.[0].input.Item.GSI2PK).toBe("SELLER#seller_001");
    expect(putCall?.[0].input.Item.origin).toBe("Recife");
    expect(JSON.parse(response.body ?? "{}").data.trip.origin).toBe("Recife");
  });

  it.each([
    ["2027-02-29", "2027-03-01"],
    ["2028-04-31", "2028-05-01"],
    ["2028-05-04", "2028-05-03"],
    ["29/02/2028", "2028-03-01"],
    ["0000-01-01", "2028-03-01"]
  ])("rejects an invalid trip period %s to %s before writing", async (startDate, endDate) => {
    mocks.authenticate.mockResolvedValue({ userId: "admin_001", roles: ["ADMIN"], rawClaims: {} });
    const response = await upsertTrip(baseEvent({
      body: { title: "Viagem", destination: "Lisboa", clientId: "client_001", status: "DRAFT", startDate, endDate }
    }));
    expect(response.statusCode).toBe(400);
    expect(mocks.dynamoSend).not.toHaveBeenCalled();
  });

  it("blocks a seller from creating a trip for a client outside their portfolio", async () => {
    mocks.authenticate.mockResolvedValue({
      userId: "seller_001",
      roles: ["SELLER"],
      rawClaims: {}
    });
    mocks.dynamoSend.mockImplementation(async (command: { constructor: { name: string } }) => {
      if (command.constructor.name === "QueryCommand") {
        return { Items: [] };
      }

      throw new Error(`Unexpected command ${command.constructor.name}`);
    });

    const response = await upsertTrip(
      baseEvent({
        body: {
          title: "Lisboa 2026",
          destination: "Lisboa",
          startDate: "2026-10-10",
          endDate: "2026-10-18",
          status: "DRAFT",
          clientId: "unassigned-client"
        }
      })
    );
    const body = JSON.parse(response.body ?? "{}");

    expect(response.statusCode).toBe(403);
    expect(body.error.message).toBe("Seller can only create trips for clients in their portfolio");
  });

  it("blocks a seller from reassigning an existing trip to a different client", async () => {
    mocks.authenticate.mockResolvedValue({
      userId: "seller_001",
      roles: ["SELLER"],
      rawClaims: {}
    });

    const response = await upsertTrip(
      baseEvent({
        body: {
          tripId: "trip_001",
          title: "Paris 2026",
          destination: "Paris",
          startDate: "2026-09-10",
          endDate: "2026-09-18",
          status: "CONFIRMED",
          clientId: "client_002"
        }
      })
    );
    const body = JSON.parse(response.body ?? "{}");

    expect(response.statusCode).toBe(403);
    expect(body.error.message).toBe("Seller cannot change the client assigned to a trip");
  });

  it("blocks sellers from updating trips assigned to another seller", async () => {
    mocks.authenticate.mockResolvedValue({
      userId: "seller_999",
      roles: ["SELLER"],
      rawClaims: {}
    });

    const response = await upsertTrip(
      baseEvent({
        body: {
          tripId: "trip_001",
          title: "Paris 2026",
          destination: "Paris",
          startDate: "2026-09-10",
          endDate: "2026-09-18",
          status: "CONFIRMED",
          clientId: "client_001"
        }
      })
    );
    const body = JSON.parse(response.body ?? "{}");

    expect(response.statusCode).toBe(403);
    expect(body.error.message).toBe("Seller cannot update trips assigned to another seller");
  });

  it("blocks clients from creating trips", async () => {
    const response = await upsertTrip(
      baseEvent({
        body: {
          title: "Paris 2026",
          destination: "Paris",
          startDate: "2026-09-10",
          endDate: "2026-09-18",
          status: "CONFIRMED",
          clientId: "client_001"
        }
      })
    );
    const body = JSON.parse(response.body ?? "{}");

    expect(response.statusCode).toBe(403);
    expect(body.error.message).toBe("User is not allowed to manage trips");
  });

  it("creates a PDF upload URL for the seller that manages the trip", async () => {
    mocks.authenticate.mockResolvedValue({
      userId: "seller_001",
      roles: ["SELLER"],
      rawClaims: {}
    });

    const response = await createDocumentUploadUrl(
      baseEvent({
        pathParameters: { tripId: "trip_001" },
        body: {
          fileName: "voucher.pdf",
          documentType: "HOTEL",
          contentType: "application/pdf",
          sizeBytes: 1234,
          status: "AVAILABLE"
        }
      })
    );
    const body = JSON.parse(response.body ?? "{}");
    const transactionCall = mocks.dynamoSend.mock.calls.find(
      ([command]) => command.constructor.name === "TransactWriteCommand"
    );

    expect(response.statusCode).toBe(201);
    expect(body.data.upload.url).toBe("https://documents.s3.example.com");
    expect(body.data.upload.method).toBe("POST");
    expect(body.data.upload.fields.Policy).toBe("signed-policy");
    expect(transactionCall?.[0].input.TransactItems).toHaveLength(3);
    expect(transactionCall?.[0].input.TransactItems[0].Put.Item.entityType).toBe("Document");
    expect(transactionCall?.[0].input.TransactItems[0].Put.Item.documentType).toBe("HOTEL");
    expect(transactionCall?.[0].input.TransactItems[0].Put.Item.status).toBe("PENDING_UPLOAD");
    expect(transactionCall?.[0].input.TransactItems[1].Update.UpdateExpression).toContain(
      "destinationImageKey = if_not_exists(destinationImageKey, :destinationImageKey)"
    );
    expect(
      transactionCall?.[0].input.TransactItems[1].Update.ExpressionAttributeValues[
        ":destinationImageKey"
      ]
    ).toBe("paris");

    expect(mocks.createPresignedPost).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        Bucket: "documents",
        Conditions: expect.arrayContaining([
          ["content-length-range", 1, 25 * 1024 * 1024],
          ["eq", "$Content-Type", "application/pdf"]
        ])
      })
    );
  });

  it("rejects a declared upload size above the policy limit", async () => {
    mocks.authenticate.mockResolvedValue({
      userId: "seller_001",
      roles: ["SELLER"],
      rawClaims: {}
    });

    const response = await createDocumentUploadUrl(
      baseEvent({
        pathParameters: { tripId: "trip_001" },
        body: {
          fileName: "voucher.pdf",
          contentType: "application/pdf",
          sizeBytes: 25 * 1024 * 1024 + 1
        }
      })
    );

    expect(response.statusCode).toBe(400);
    expect(mocks.createPresignedPost).not.toHaveBeenCalled();
    expect(mocks.dynamoSend).not.toHaveBeenCalled();
  });

  it("blocks clients from creating document upload URLs", async () => {
    const response = await createDocumentUploadUrl(
      baseEvent({
        pathParameters: { tripId: "trip_001" },
        body: {
          fileName: "voucher.pdf",
          contentType: "application/pdf",
          sizeBytes: 1234
        }
      })
    );
    const body = JSON.parse(response.body ?? "{}");

    expect(response.statusCode).toBe(403);
    expect(body.error.message).toBe("User is not allowed to manage documents for this trip");
  });

  it("creates a download URL for an accessible document", async () => {
    mocks.dynamoSend.mockImplementation(async (command: { constructor: { name: string } }) => {
      if (command.constructor.name === "GetCommand") {
        const key = (command as any).input.Key;
        return key.SK === "META" ? { Item: trip } : { Item: document };
      }

      throw new Error(`Unexpected command ${command.constructor.name}`);
    });

    const response = await createDocumentDownloadUrl(
      baseEvent({ pathParameters: { tripId: "trip_001", documentId: "doc_001" } })
    );
    const body = JSON.parse(response.body ?? "{}");

    expect(response.statusCode).toBe(200);
    expect(body.data.download.url).toBe("https://signed.example.com");
    expect(body.data.document.documentId).toBe("doc_001");
  });

  it("does not create download URLs for documents awaiting approval", async () => {
    mocks.dynamoSend.mockImplementation(async (command: { constructor: { name: string } }) => {
      if (command.constructor.name === "GetCommand") {
        const key = (command as any).input.Key;
        return key.SK === "META"
          ? { Item: trip }
          : { Item: { ...document, status: "PENDING_UPLOAD" } };
      }

      throw new Error(`Unexpected command ${command.constructor.name}`);
    });

    const response = await createDocumentDownloadUrl(
      baseEvent({ pathParameters: { tripId: "trip_001", documentId: "doc_001" } })
    );
    const body = JSON.parse(response.body ?? "{}");

    expect(response.statusCode).toBe(409);
    expect(body.error.message).toBe("Document is not available for download");
    expect(mocks.getSignedUrl).not.toHaveBeenCalled();
  });

  it("approves an uploaded PDF and records its actual size", async () => {
    mocks.authenticate.mockResolvedValue({
      userId: "seller_001",
      roles: ["SELLER"],
      rawClaims: {}
    });
    mocks.dynamoSend.mockImplementation(async (command: { constructor: { name: string } }) => {
      if (command.constructor.name === "GetCommand") {
        const key = (command as any).input.Key;
        return key.SK === "META" ? { Item: trip } : { Item: document };
      }

      if (command.constructor.name === "TransactWriteCommand") {
        return {};
      }

      throw new Error(`Unexpected command ${command.constructor.name}`);
    });
    mocks.s3Send.mockImplementation(async (command: { constructor: { name: string } }) => {
      if (command.constructor.name === "HeadObjectCommand") {
        return { ContentLength: 512, ContentType: "application/pdf" };
      }

      if (command.constructor.name === "GetObjectCommand") {
        return {
          Body: {
            transformToByteArray: async () => new TextEncoder().encode("%PDF-")
          }
        };
      }

      throw new Error(`Unexpected command ${command.constructor.name}`);
    });

    const response = await updateDocumentStatus(
      baseEvent({
        pathParameters: { tripId: "trip_001", documentId: "doc_001" },
        body: { status: "AVAILABLE" }
      })
    );
    const body = JSON.parse(response.body ?? "{}");
    const transactionCall = mocks.dynamoSend.mock.calls.find(
      ([command]) => command.constructor.name === "TransactWriteCommand"
    );
    const headCall = mocks.s3Send.mock.calls.find(
      ([command]) => command.constructor.name === "HeadObjectCommand"
    );
    const signatureCall = mocks.s3Send.mock.calls.find(
      ([command]) => command.constructor.name === "GetObjectCommand"
    );

    expect(response.statusCode).toBe(200);
    expect(body.data.document.status).toBe("AVAILABLE");
    expect(body.data.document.sizeBytes).toBe(512);
    expect(transactionCall?.[0].input.TransactItems[0].Update.ExpressionAttributeValues[":sizeBytes"]).toBe(512);
    expect(transactionCall?.[0].input.TransactItems[1].Put.Item.action).toBe("DOCUMENT_APPROVED");
    expect(headCall?.[0].input).toEqual({ Bucket: "documents", Key: document.s3Key });
    expect(signatureCall?.[0].input.Range).toBe("bytes=0-4");
  });

  it("does not approve an object that does not contain a PDF signature", async () => {
    mocks.authenticate.mockResolvedValue({
      userId: "seller_001",
      roles: ["SELLER"],
      rawClaims: {}
    });
    mocks.dynamoSend.mockImplementation(async (command: { constructor: { name: string }; input?: any }) => {
      if (command.constructor.name === "GetCommand") {
        return command.input?.Key?.SK === "META" ? { Item: trip } : { Item: document };
      }

      throw new Error(`Unexpected command ${command.constructor.name}`);
    });
    mocks.s3Send.mockImplementation(async (command: { constructor: { name: string } }) => {
      if (command.constructor.name === "HeadObjectCommand") {
        return { ContentLength: 512, ContentType: "application/pdf" };
      }

      if (command.constructor.name === "GetObjectCommand") {
        return {
          Body: {
            transformToByteArray: async () => new TextEncoder().encode("hello")
          }
        };
      }

      throw new Error(`Unexpected command ${command.constructor.name}`);
    });

    const response = await updateDocumentStatus(
      baseEvent({
        pathParameters: { tripId: "trip_001", documentId: "doc_001" },
        body: { status: "AVAILABLE" }
      })
    );
    const body = JSON.parse(response.body ?? "{}");

    expect(response.statusCode).toBe(409);
    expect(body.error.message).toBe("Uploaded document is not a valid PDF");
    expect(mocks.dynamoSend.mock.calls.some(([command]) =>
      command.constructor.name === "TransactWriteCommand"
    )).toBe(false);
  });

  it("requires administrators to approve documents when review is enabled", async () => {
    mocks.authenticate.mockResolvedValue({
      userId: "seller_001",
      roles: ["SELLER"],
      rawClaims: {}
    });
    config.requireDocumentReview = true;

    const response = await updateDocumentStatus(
      baseEvent({
        pathParameters: { tripId: "trip_001", documentId: "doc_001" },
        body: { status: "AVAILABLE" }
      })
    );
    const body = JSON.parse(response.body ?? "{}");

    expect(response.statusCode).toBe(403);
    expect(body.error.message).toContain("Only administrators can approve");
    expect(mocks.dynamoSend.mock.calls.some(([command]) =>
      command.constructor.name === "TransactWriteCommand"
    )).toBe(false);
  });

  it("deletes a trip document for the managing seller", async () => {
    mocks.authenticate.mockResolvedValue({
      userId: "seller_001",
      roles: ["SELLER"],
      rawClaims: {}
    });
    mocks.dynamoSend.mockImplementation(async (command: { constructor: { name: string } }) => {
      if (command.constructor.name === "GetCommand") {
        const key = (command as any).input.Key;
        return key.SK === "META" ? { Item: trip } : { Item: document };
      }

      if (command.constructor.name === "DeleteCommand" || command.constructor.name === "PutCommand") {
        return {};
      }

      throw new Error(`Unexpected command ${command.constructor.name}`);
    });

    const response = await deleteTripDocument(
      baseEvent({ pathParameters: { tripId: "trip_001", documentId: "doc_001" } })
    );
    const deleteCall = mocks.dynamoSend.mock.calls.find(
      ([command]) => command.constructor.name === "DeleteCommand"
    );

    expect(response.statusCode).toBe(200);
    expect(deleteCall?.[0].input.Key).toEqual({ PK: "TRIP#trip_001", SK: "DOC#doc_001" });
    expect(mocks.s3Send).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          Bucket: "documents",
          Key: document.s3Key
        })
      })
    );
  });
});
