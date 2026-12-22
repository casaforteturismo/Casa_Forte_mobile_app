import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { copyFile, mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { constants as fsConstants, existsSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createHash, pbkdf2Sync, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { inferDestinationImageKey } from "./domain/destinationImageKey.js";
import { reconcileTripUpdate } from "./office/tripConsistency.js";
import {
  parseTravelDetails,
  travelDocumentTypeSchema,
  type FlightSegment,
  type TravelDocumentType
} from "./domain/travelDetails.js";
import { touristDestinationsSchema, validateTouristCoordinates, type TouristDestination } from "./domain/touristDestinations.js";
import { nextTripUpdateTime, parseTripRoute, tripEditConflict, type TripRouteLeg } from "./domain/tripRoute.js";
import { validateTripPeriod } from "./domain/tripDates.js";
import {
  decodeLocalUserCursor,
  encodeLocalUserCursor,
  parseUserListQuery
} from "./domain/userListing.js";
import {
  activationUrl, createActivationToken, hashActivationToken, invalidActivationMessage, invalidFirstAccess,
  parseClientActivation, parseClientInvitation
} from "./domain/clientActivation.js";
import { assertActivationEmailConfigured, sendActivationEmail } from "./services/activationEmail.js";
import { hasClientProfile, parseClientProfileUpdate, profileConflict } from "./domain/clientProfile.js";
import type { ClientProfileState } from "./contracts/clientActivation.js";
import { HttpError } from "./shared/http.js";
import type { CrmState } from "./contracts/crm.js";
import { assertCrmActor, crmSnapshot, createCrmOpportunity, createCrmTask, emptyCrmState, updateCrmOpportunity, updateCrmTask } from "./domain/crm.js";
import type { OfficeState } from "./contracts/office.js";
import { emptyOfficeState, officeSnapshot, publicAgency, canReadTrip } from "./office/common.js";
import { applyOfficeCommand } from "./office/index.js";
import { canReadDocument, travelerExperience, saveTravelerChecklist } from "./office/operations.js";
import { publicAction, respondAsTraveler } from "./office/relationship.js";
import { runOfficeAutomations } from "./office/automations.js";
import { createPostgresStore, type Snapshot, type FileChange } from "./storage/postgres.js";

type Role = "CLIENT" | "SELLER" | "ADMIN";
type Mode = "client" | "seller" | "admin";
type TripStatus = "DRAFT" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "BLOCKED";
type DocumentStatus = "PENDING_UPLOAD" | "AVAILABLE" | "ARCHIVED";

type LocalUser = {
  userId: string;
  mode: Mode;
  role: Role;
  username: string;
  email: string;
  passwordHash?: string;
  passwordSalt?: string;
  passwordSetupRequired?: boolean;
  activationTokenHash?: string;
  activationExpiresAt?: number;
  clientProfile?: ClientProfileState;
  active: boolean;
  createdAt: string;
};

type LocalSession = {
  tokenHash: string;
  userId: string;
  expiresAt: number;
};

type LocalTrip = {
  tripId: string;
  title: string;
  destination: string;
  origin?: string;
  touristDestinations?: TouristDestination[];
  routeLegs?: TripRouteLeg[];
  destinationImageKey?: string;
  imageKey?: string;
  imageUrl?: string;
  airportName?: string;
  airline?: string;
  boardingDate?: string;
  boardingTime?: string;
  flightNumber?: string;
  seat?: string;
  boardingGate?: string;
  flightStatus?: string;
  flightLocator?: string;
  flightSegments?: FlightSegment[];
  carryOnBaggage?: string;
  checkedBaggage?: string;
  roomNumber?: string;
  floor?: string;
  hotelName?: string;
  checkInDate?: string;
  checkOutDate?: string;
  hotelAddress?: string;
  hotelPhone?: string;
  hotelReservationCode?: string;
  hotelRoomType?: string;
  hotelRoomCount?: string;
  checkInTime?: string;
  checkOutTime?: string;
  insuranceProvider?: string;
  insurancePlan?: string;
  insuranceStartDate?: string;
  insuranceEndDate?: string;
  insuranceEmergencyPhone?: string;
  insuranceCoverageSummary?: string;
  transferProvider?: string;
  transferDate?: string;
  transferTime?: string;
  transferPickupLocation?: string;
  transferDropoffLocation?: string;
  transferContact?: string;
  transferReference?: string;
  startDate: string;
  endDate: string;
  status: TripStatus;
  clientId: string;
  buyerContactId?: string;
  clientName?: string;
  sellerId?: string;
  createdAt: string;
  updatedAt: string;
};

type LocalDocument = {
  documentId: string;
  tripId: string;
  fileName: string;
  documentType: string;
  contentType: "application/pdf";
  sizeBytes: number;
  status: DocumentStatus;
  localPath?: string;
  createdAt: string;
  updatedAt: string;
  createdByUserId: string;
  audience?: "TRIP" | "PARTICIPANTS";
  participantIds?: string[];
};

type LocalUpload = {
  uploadId: string;
  documentId: string;
  tripId: string;
  expiresAt: number;
};

type LocalDownload = {
  downloadId: string;
  documentId: string;
  expiresAt: number;
};

type LocalItineraryDocumentRef = {
  documentId: string;
  fileName: string;
  s3Bucket: string;
  s3Key: string;
  contentType: string;
};

type LocalItinerary = {
  itineraryId: string;
  tripId: string;
  title: string;
  days: Array<{
    date: string;
    summary?: string;
    activities: Array<{
      time?: string;
      title: string;
      type: string;
      location?: {
        name: string;
        address?: string;
        lat?: number;
        lng?: number;
        placeId?: string;
      };
      notes?: string;
    }>;
  }>;
  documentRefs: LocalItineraryDocumentRef[];
  createdByUserId: string;
  status: "ACTIVE";
  createdAt: string;
  updatedAt: string;
};

type LocalDb = {
  users: LocalUser[];
  sessions: LocalSession[];
  trips: LocalTrip[];
  documents: LocalDocument[];
  uploads: LocalUpload[];
  downloads: LocalDownload[];
  itineraries: LocalItinerary[];
  crm: CrmState;
  office: OfficeState;
};

type AuthenticatedRequest = {
  token: string;
  user: LocalUser;
};

const hostingMode = process.env.APP_HOSTING_MODE === "render";
if (process.env.APP_HOSTING_MODE && !["local", "render"].includes(process.env.APP_HOSTING_MODE)) {
  throw new Error("APP_HOSTING_MODE must be either 'local' or 'render'.");
}
const port = Number(hostingMode ? process.env.PORT ?? process.env.LOCAL_API_PORT ?? 3333 : process.env.LOCAL_API_PORT ?? 3333);
const host = hostingMode ? "0.0.0.0" : process.env.LOCAL_API_HOST ?? "127.0.0.1";
const dataDir = resolve(process.env.LOCAL_DATA_DIR ?? join(process.cwd(), "..", "local-data"));
const dbPath = join(dataDir, "db.json");
const databaseUrl = process.env.DATABASE_URL?.trim();
if (process.env.DATABASE_URL !== undefined && !databaseUrl) {
  throw new Error("DATABASE_URL is empty. Configure a PostgreSQL connection string or remove the variable to use local storage.");
}
const postgres = databaseUrl ? createPostgresStore(databaseUrl) : undefined;
const postgresSnapshots = new WeakMap<LocalDb, Snapshot<LocalDb>>();
const pendingFiles = new WeakMap<LocalDb, FileChange[]>();
const uploadsDir = join(dataDir, "uploads");
const webDistDir = resolve(process.env.LOCAL_WEB_DIR ?? (hostingMode
  ? join(process.cwd(), "web", "dist")
  : join(process.cwd(), "..", "..", "web", "dist")));
const sessionTtlMs = 7 * 24 * 60 * 60 * 1000;
const transientTokenTtlMs = 10 * 60 * 1000;
const jsonBodyMaxBytes = 1024 * 1024;
const pdfUploadMaxBytes = 25 * 1024 * 1024;
const loginWindowMs = 15 * 60 * 1000;
const loginMaxFailures = 5;
const loginFailures = new Map<string, { count: number; windowStartedAt: number; blockedUntil: number }>();
const activationAttempts = new Map<string, { count: number; windowStartedAt: number }>();
const activationResends = new Map<string, number>();
const bootstrapAdminEmail = process.env.LOCAL_BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
const bootstrapAdminPassword = process.env.LOCAL_BOOTSTRAP_ADMIN_PASSWORD;
const bootstrapAdminName = process.env.LOCAL_BOOTSTRAP_ADMIN_NAME?.trim() || "Administrador local";
const requireDocumentReview = process.env.LOCAL_REQUIRE_DOCUMENT_REVIEW === "true";
const legacyDemoEmails = new Set([
  "maria.silva@email.com",
  "cliente.teste@example.com",
  "george.lira@casaforteturismo.com.br",
  "vendedor@casaforteturismo.com.br"
]);
const legacyDemoUserIds = new Set(["c1", "demo-client-test-web", "admin-george", "seller-casa-forte"]);

const bootstrapPasswordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/;
const maxPdfSizeBytes = 25 * 1024 * 1024;
const mutableTripStatuses: TripStatus[] = ["DRAFT", "CONFIRMED", "IN_PROGRESS"];

const createItinerarySchema = z.object({
  title: z.string().min(3).max(120),
  days: z.array(z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    summary: z.string().max(500).optional(),
    activities: z.array(z.object({
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
      title: z.string().min(1).max(160),
      type: z.enum(["FLIGHT", "HOTEL", "TRANSFER", "TOUR", "RESTAURANT", "FREE_TIME", "DOCUMENT", "OTHER"]),
      location: z.object({
        name: z.string().min(1).max(160),
        address: z.string().max(300).optional(),
        lat: z.number().min(-90).max(90).optional(),
        lng: z.number().min(-180).max(180).optional(),
        placeId: z.string().max(160).optional()
      }).optional(),
      notes: z.string().max(1200).optional()
    })).min(1).max(30)
  })).min(1).max(45),
  documentIds: z.array(z.string().min(3).max(80)).max(25).default([]).refine(
    (documentIds) => new Set(documentIds).size === documentIds.length,
    "documentIds must be unique"
  )
});

const createDocumentUploadSchema = z.object({
  fileName: z.string().min(1).max(180),
  documentType: z.enum(["FLIGHT", "HOTEL", "TRANSFER", "INSURANCE", "ITINERARY", "CRUISE", "TICKET", "OTHER"]).default("OTHER"),
  contentType: z.literal("application/pdf"),
  sizeBytes: z.number().int().min(1).max(maxPdfSizeBytes),
  status: z.enum(["PENDING_UPLOAD", "AVAILABLE"]).default("PENDING_UPLOAD"),
  audience: z.enum(["TRIP", "PARTICIPANTS"]).default("TRIP"),
  participantIds: z.array(z.string().min(1).max(100)).max(200).default([])
});

const updateDocumentStatusSchema = z.object({
  status: z.enum(["AVAILABLE", "ARCHIVED"])
});

const updateTripTravelDetailsSchema = z.object({
  documentType: travelDocumentTypeSchema,
  fields: z.unknown()
}).strict();

if (process.env.LOCAL_REQUIRE_DOCUMENT_REVIEW && !["true", "false"].includes(process.env.LOCAL_REQUIRE_DOCUMENT_REVIEW)) {
  throw new Error("LOCAL_REQUIRE_DOCUMENT_REVIEW must be either 'true' or 'false'.");
}

if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error("LOCAL_API_PORT must be an integer between 0 and 65535.");
}

if (!hostingMode && !new Set(["127.0.0.1", "::1", "localhost"]).has(host)) {
  throw new Error(
    "The local API can only bind to loopback. Use a TLS reverse proxy on this machine for remote access."
  );
}

if (Boolean(bootstrapAdminEmail) !== Boolean(bootstrapAdminPassword)) {
  throw new Error("Set both LOCAL_BOOTSTRAP_ADMIN_EMAIL and LOCAL_BOOTSTRAP_ADMIN_PASSWORD.");
}

if (bootstrapAdminEmail && !z.string().email().safeParse(bootstrapAdminEmail).success) {
  throw new Error("LOCAL_BOOTSTRAP_ADMIN_EMAIL must be a valid email address.");
}

if (bootstrapAdminPassword && !bootstrapPasswordPattern.test(bootstrapAdminPassword)) {
  throw new Error(
    "LOCAL_BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters and include uppercase, lowercase, number and symbol."
  );
}

const configuredPublicBaseUrl = process.env.LOCAL_PUBLIC_BASE_URL?.replace(/\/+$/, "");
if (configuredPublicBaseUrl) {
  const parsedPublicBaseUrl = new URL(configuredPublicBaseUrl);
  if (
    parsedPublicBaseUrl.protocol !== "https:" ||
    parsedPublicBaseUrl.origin !== configuredPublicBaseUrl ||
    parsedPublicBaseUrl.username ||
    parsedPublicBaseUrl.password
  ) {
    throw new Error("LOCAL_PUBLIC_BASE_URL must be an HTTPS origin without credentials or a path.");
  }
}

const corsOriginValues = process.env.LOCAL_CORS_ORIGINS === undefined
  ? hostingMode ? [] : ["http://localhost:5173", "http://127.0.0.1:5173"]
  : process.env.LOCAL_CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean);
if (corsOriginValues.includes("*")) {
  throw new Error("LOCAL_CORS_ORIGINS must list explicit origins; wildcard '*' is not allowed.");
}
for (const origin of corsOriginValues) {
  const parsedOrigin = new URL(origin);
  if (parsedOrigin.origin !== origin) {
    throw new Error(`LOCAL_CORS_ORIGINS value must be an origin without a path: ${origin}`);
  }
}
const localCorsOrigins = new Set(corsOriginValues);

const requestWrites = new Set(["POST", "PUT", "DELETE"]);
let databaseWriteTail: Promise<void> = Promise.resolve();
let storageInitialization: Promise<void> | undefined;

const acquireDatabaseWriteLock = async () => {
  const previous = databaseWriteTail;
  let release: () => void = () => {};
  databaseWriteTail = new Promise<void>((resolveLock) => {
    release = resolveLock;
  });
  await previous;
  return release;
};

const roleToMode = (role: Role): Mode => role.toLowerCase() as Mode;

const normalizeEmail = (email: string) => email.trim().toLowerCase();

const hashPassword = (password: string, salt = randomBytes(16).toString("hex")) => ({
  hash: pbkdf2Sync(password, salt, 120_000, 32, "sha256").toString("hex"),
  salt
});

const verifyPassword = (password: string, user: LocalUser) => {
  if (!user.passwordHash || !user.passwordSalt || user.passwordSetupRequired) return false;
  const expected = Buffer.from(user.passwordHash, "hex");
  const actual = Buffer.from(hashPassword(password, user.passwordSalt).hash, "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

const publicUser = (user: LocalUser) => ({
  userId: user.userId,
  clientId: user.userId,
  username: user.username,
  email: user.email,
  role: user.role,
  mode: user.mode,
  active: user.active,
  passwordSetupRequired: user.passwordSetupRequired ?? false,
  createdAt: user.createdAt
});

const makeUser = (input: {
  userId: string;
  role: Role;
  username: string;
  email: string;
  password: string;
  createdAt?: string;
}): LocalUser => {
  const password = hashPassword(input.password);

  return {
    userId: input.userId,
    mode: roleToMode(input.role),
    role: input.role,
    username: input.username,
    email: normalizeEmail(input.email),
    passwordHash: password.hash,
    passwordSalt: password.salt,
    active: true,
    createdAt: input.createdAt ?? new Date().toISOString()
  };
};

const buildSeedDb = (): LocalDb => ({
  users: [],
  sessions: [],
  trips: [],
  documents: [],
  uploads: [],
  downloads: [],
  itineraries: [],
  crm: emptyCrmState(),
  office: emptyOfficeState()
});

const hashSessionToken = (token: string) => createHash("sha256").update(token).digest("hex");

const normalizeDb = (raw: string): LocalDb => {
  const parsed = JSON.parse(raw) as Omit<Partial<LocalDb>, "sessions"> & {
    sessions?: Array<{ token?: string; tokenHash?: string; userId: string; expiresAt: number }>;
  };
  return {
    users: parsed.users ?? [],
    sessions: (parsed.sessions ?? []).flatMap((session) => {
      if (session.tokenHash) {
        return [{ tokenHash: session.tokenHash, userId: session.userId, expiresAt: session.expiresAt }];
      }
      // Hash preexisting tokens on upgrade, retaining their current expiry.
      return session.token
        ? [{ tokenHash: hashSessionToken(session.token), userId: session.userId, expiresAt: session.expiresAt }]
        : [];
    }),
    trips: parsed.trips ?? [],
    documents: parsed.documents ?? [],
    uploads: parsed.uploads ?? [],
    downloads: parsed.downloads ?? [],
    itineraries: parsed.itineraries ?? [],
    crm: parsed.crm ?? emptyCrmState(),
    office: parsed.office ?? emptyOfficeState()
  };
};

const prepareInitialAdmin = (db: LocalDb) => {
  let changed = false;

  for (const user of db.users) {
    if ((legacyDemoEmails.has(user.email) || legacyDemoUserIds.has(user.userId)) && user.active) {
      user.active = false;
      changed = true;
    }
  }

  if (!db.users.some((user) => user.role === "ADMIN" && user.active)) {
    if (!bootstrapAdminEmail || !bootstrapAdminPassword) {
      throw new Error(
        "No active local administrator exists. Set LOCAL_BOOTSTRAP_ADMIN_EMAIL and LOCAL_BOOTSTRAP_ADMIN_PASSWORD to initialize or recover one."
      );
    }

    const admin = db.users.find((user) => user.email === bootstrapAdminEmail);
    if (admin && admin.role !== "ADMIN") {
      throw new Error("LOCAL_BOOTSTRAP_ADMIN_EMAIL already belongs to a non-admin user.");
    }

    if (admin) {
      const password = hashPassword(bootstrapAdminPassword);
      admin.passwordHash = password.hash;
      admin.passwordSalt = password.salt;
      admin.active = true;
      if (admin.username !== bootstrapAdminName) admin.username = bootstrapAdminName;
    } else {
      db.users.push(makeUser({
        userId: randomUUID(),
        role: "ADMIN",
        username: bootstrapAdminName,
        email: bootstrapAdminEmail,
        password: bootstrapAdminPassword
      }));
    }
    changed = true;
  }

  return changed;
};

const initializeStorage = async () => {
  if (postgres) {
    await postgres.migrate();
    if (existsSync(dbPath) && !await postgres.hasState()) {
      throw new Error("Local data exists. Run npm run db:import-local before starting with PostgreSQL to preserve users, trips and PDFs.");
    }
    await postgres.initialize(buildSeedDb(), (raw) => {
      const db = normalizeDb(JSON.stringify(raw));
      prepareInitialAdmin(db);
      return db;
    });
    return;
  }
  await mkdir(dataDir, { recursive: true });
  await mkdir(uploadsDir, { recursive: true });

  if (!existsSync(dbPath)) {
    await writeDb(buildSeedDb());
  }

  const raw = await readFile(dbPath, "utf8");
  const parsed = JSON.parse(raw) as {
    itineraries?: unknown;
    sessions?: Array<{ token?: string; tokenHash?: string }>;
  };
  const hasLegacySessionTokens = parsed.sessions?.some((session) => Boolean(session.token) && !session.tokenHash) ?? false;
  const db = normalizeDb(raw);
  if (prepareInitialAdmin(db) || hasLegacySessionTokens || !Array.isArray(parsed.itineraries)) {
    await writeDb(db);
  }
};

const ensureStorage = async () => {
  storageInitialization ??= initializeStorage();
  return storageInitialization;
};

const readDb = async (): Promise<LocalDb> => {
  await ensureStorage();
  if (postgres) {
    const snapshot = await postgres.read<LocalDb>();
    const db = normalizeDb(JSON.stringify(snapshot.data));
    snapshot.data = db;
    postgresSnapshots.set(db, snapshot);
    return db;
  }
  const raw = await readFile(dbPath, "utf8");
  return normalizeDb(raw);
};

let lastDatabaseBackup = "";
const writeDb = async (db: LocalDb) => {
  if (postgres) {
    const snapshot = postgresSnapshots.get(db);
    if (!snapshot) throw new Error("Cannot save PostgreSQL state without its revision.");
    await postgres.save(snapshot, pendingFiles.get(db));
    pendingFiles.delete(db);
    return;
  }
  await mkdir(dirname(dbPath), { recursive: true });
  const backupDay = new Date().toISOString().slice(0, 10);
  if (lastDatabaseBackup !== backupDay && existsSync(dbPath)) {
    const backupDir = join(dataDir, "backups");
    await mkdir(backupDir, { recursive: true });
    try { await copyFile(dbPath, join(backupDir, `db-${backupDay}.json`), fsConstants.COPYFILE_EXCL); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
    lastDatabaseBackup = backupDay;
  }
  const tmpPath = `${dbPath}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(tmpPath, JSON.stringify(db, null, 2), { flag: "wx", mode: 0o600 });
  // Windows scanners can briefly hold the destination after a read/backup.
  // Keep atomic replacement and retry only transient sharing violations.
  for (let attempt = 0; ; attempt += 1) {
    try { await rename(tmpPath, dbPath); break; }
    catch (error) {
      if (attempt >= 7 || !["EPERM", "EACCES", "EBUSY"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
      await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
};

const documentContent = async (document: LocalDocument): Promise<Buffer | undefined> => {
  if (postgres) return postgres.readFile(document.documentId);
  if (!document.localPath) return undefined;
  try { return await readFile(document.localPath); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
};

export const readBodyBuffer = async (request: IncomingMessage, maxBytes: number) =>
  new Promise<Buffer>((resolveBody, rejectBody) => {
    const declaredLength = Number(request.headers["content-length"]);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      request.on("error", rejectBody);
      request.resume();
      rejectBody(Object.assign(new Error("Request body is too large"), { statusCode: 413 }));
      return;
    }

    const chunks: Buffer[] = [];
    let size = 0;
    let rejected = false;

    request.on("data", (chunk) => {
      if (rejected) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > maxBytes) {
        rejected = true;
        chunks.length = 0;
        rejectBody(Object.assign(new Error("Request body is too large"), { statusCode: 413 }));
        return;
      }
      chunks.push(buffer);
    });
    request.on("end", () => {
      if (!rejected) resolveBody(Buffer.concat(chunks));
    });
    request.on("error", rejectBody);
  });

const readJsonBody = async <T>(request: IncomingMessage): Promise<T> => {
  const buffer = await readBodyBuffer(request, jsonBodyMaxBytes);

  if (buffer.length === 0) {
    return {} as T;
  }

  try {
    return JSON.parse(buffer.toString("utf8")) as T;
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON"), { statusCode: 400 });
  }
};

const corsHeaders = {
  "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS",
  "access-control-allow-headers": "authorization,content-type",
  "access-control-max-age": "86400",
  vary: "Origin"
};

const sendJson = (response: ServerResponse, statusCode: number, data: unknown, requestId = randomUUID()) => {
  response.writeHead(statusCode, {
    ...corsHeaders,
    "content-type": "application/json"
  });
  response.end(JSON.stringify({ success: statusCode < 400, data, requestId }));
};

const sendError = (
  response: ServerResponse,
  statusCode: number,
  message: string,
  details?: unknown,
  requestId = randomUUID()
) => {
  response.writeHead(statusCode, {
    ...corsHeaders,
    "content-type": "application/json"
  });
  response.end(
    JSON.stringify({
      success: false,
      error: { message, details },
      requestId
    })
  );
};

const getHeader = (request: IncomingMessage, name: string) => {
  const value = request.headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
};

const requireAuth = (request: IncomingMessage, db: LocalDb): AuthenticatedRequest => {
  const authorization = getHeader(request, "authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];

  if (!token) {
    throw Object.assign(new Error("Missing Bearer token"), { statusCode: 401 });
  }

  const now = Date.now();
  const tokenHash = hashSessionToken(token);
  const session = db.sessions.find((candidate) => candidate.tokenHash === tokenHash && candidate.expiresAt > now);
  const user = session ? db.users.find((candidate) => candidate.userId === session.userId) : undefined;

  if (!session || !user?.active || user.passwordSetupRequired) {
    throw Object.assign(new Error("Invalid or expired token"), { statusCode: 401 });
  }

  return { token, user };
};

const requireRole = (user: LocalUser, role: Role) => {
  if (user.role !== role) {
    throw Object.assign(new Error(`Only ${role} users can perform this action`), { statusCode: 403 });
  }
};

const canAccessTrip = (user: LocalUser, trip: LocalTrip) => {
  if (user.role === "ADMIN") {
    return true;
  }

  if (user.role === "SELLER") {
    return trip.sellerId === user.userId;
  }

  return trip.clientId === user.userId;
};

const canManageTrip = (user: LocalUser, trip: LocalTrip) =>
  user.role === "ADMIN" || (user.role === "SELLER" && trip.sellerId === user.userId);

const inferImageKey = (trip: { destination?: string; title?: string }) => inferDestinationImageKey(trip) ?? "lisbon";

const getBaseUrl = () => {
  if (configuredPublicBaseUrl) {
    return configuredPublicBaseUrl;
  }

  const address = server.address();
  const actualPort = address && typeof address === "object" ? address.port : port;
  const baseHost = host === "::1" ? "[::1]" : host;
  return `http://${baseHost}:${actualPort}`;
};

const sanitizePdfFileName = (fileName: string) => {
  const withoutPath = fileName.replaceAll("\\", "/").split("/").at(-1) ?? "documento.pdf";
  const clean = withoutPath.replace(/[^a-zA-Z0-9._ -]/g, "_").trim() || "documento.pdf";
  return clean.toLowerCase().endsWith(".pdf") ? clean : `${clean}.pdf`;
};

const publicDocument = (document: LocalDocument) => ({
  documentId: document.documentId,
  tripId: document.tripId,
  fileName: document.fileName,
  documentType: document.documentType,
  contentType: document.contentType,
  sizeBytes: document.sizeBytes,
  status: document.status,
  createdAt: document.createdAt,
  updatedAt: document.updatedAt
});

const handleAuthLogin = async (request: IncomingMessage, response: ServerResponse, db: LocalDb) => {
  const forwardedIp = configuredPublicBaseUrl ? getHeader(request, "x-real-ip")?.trim() : undefined;
  const ip = forwardedIp && isIP(forwardedIp) ? forwardedIp : request.socket.remoteAddress ?? "unknown";
  const now = Date.now();
  for (const [key, value] of loginFailures) {
    if (now - value.windowStartedAt >= loginWindowMs * 2) loginFailures.delete(key);
  }
  let attempt = loginFailures.get(ip);
  if (!attempt || now - attempt.windowStartedAt >= loginWindowMs) {
    attempt = { count: 0, windowStartedAt: now, blockedUntil: 0 };
    loginFailures.set(ip, attempt);
  }
  if (attempt.blockedUntil > now) {
    sendError(response, 429, "Muitas tentativas de login. Aguarde antes de tentar novamente.");
    return;
  }

  const body = await readJsonBody<{ email?: string; username?: string; password?: string }>(request);
  const email = normalizeEmail(body.email ?? body.username ?? "");
  const password = body.password ?? "";
  const user = db.users.find((candidate) => candidate.email === email && candidate.active);

  if (!user || !verifyPassword(password, user)) {
    attempt.count += 1;
    if (attempt.count >= loginMaxFailures) {
      attempt.blockedUntil = now + loginWindowMs;
      sendError(response, 429, "Muitas tentativas de login. Aguarde antes de tentar novamente.");
      return;
    }
    sendError(response, 401, "E-mail ou senha invalidos");
    return;
  }

  loginFailures.delete(ip);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + sessionTtlMs;

  db.sessions = db.sessions.filter((session) => session.expiresAt > Date.now());
  db.sessions.push({ tokenHash: hashSessionToken(token), userId: user.userId, expiresAt });
  await writeDb(db);

  sendJson(response, 200, {
    user: publicUser(user),
    accessToken: token,
    idToken: token,
    expiresAt
  });
};

const handleAuthLogout = async (request: IncomingMessage, response: ServerResponse, db: LocalDb) => {
  const auth = requireAuth(request, db);
  await readJsonBody<unknown>(request);
  const tokenHash = hashSessionToken(auth.token);
  db.sessions = db.sessions.filter((session) => session.tokenHash !== tokenHash);
  await writeDb(db);
  sendJson(response, 200, { loggedOut: true });
};

const handleCreateUser = async (request: IncomingMessage, response: ServerResponse, db: LocalDb) => {
  const auth = requireAuth(request, db);
  requireRole(auth.user, "ADMIN");
  const body = await readJsonBody<{
    name?: string;
    username?: string;
    email?: string;
    password?: string;
    role?: Role;
  }>(request);
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    sendError(response, 400, "Informe os dados validos do usuario.");
    return;
  }
  if (body.role === "CLIENT") {
    const payload = parseClientInvitation(body);
    if (db.users.some((user) => user.email === payload.email)) {
      sendError(response, 409, "Usuario ja existe");
      return;
    }
    const invitation = createActivationToken();
    const url = activationUrl(invitation.token);
    await assertActivationEmailConfigured();
    await sendActivationEmail({
      email: payload.email, name: payload.name, activationUrl: url, temporaryPassword: invitation.token
    });
    const user: LocalUser = {
      userId: randomUUID(), mode: "client", role: "CLIENT", username: payload.name,
      email: payload.email, active: true, passwordSetupRequired: true,
      activationTokenHash: invitation.tokenHash, activationExpiresAt: invitation.expiresAt,
      clientProfile: hasClientProfile(payload.profile)
        ? { profile: payload.profile, version: 1 }
        : undefined,
      createdAt: new Date().toISOString()
    };
    db.users.push(user);
    await writeDb(db);
    sendJson(response, 201, { user: publicUser(user), invitationSent: true });
    return;
  }
  const name = (body.name ?? body.username ?? "").trim();
  const email = normalizeEmail(body.email ?? "");
  const role = body.role;
  const password = body.password ?? "";

  if (!name || !email || !password || !role || !["CLIENT", "SELLER", "ADMIN"].includes(role)) {
    sendError(response, 400, "Informe nome, e-mail, senha e perfil valido");
    return;
  }

  if (!bootstrapPasswordPattern.test(password)) {
    sendError(response, 400, "A senha deve ter 12 caracteres, maiuscula, minuscula, numero e simbolo");
    return;
  }

  if (db.users.some((user) => user.email === email)) {
    sendError(response, 409, "Usuario ja existe");
    return;
  }

  const user = makeUser({
    userId: randomUUID(),
    role,
    username: name,
    email,
    password
  });

  db.users.push(user);
  await writeDb(db);
  sendJson(response, 201, { user: publicUser(user) });
};

const handleResendActivation = async (
  request: IncomingMessage, response: ServerResponse, db: LocalDb, userId: string
) => {
  const auth = requireAuth(request, db);
  requireRole(auth.user, "ADMIN");
  await readJsonBody<unknown>(request);
  const user = db.users.find((candidate) => candidate.userId === userId && candidate.role === "CLIENT");
  if (!user) {
    sendError(response, 404, "Cliente nao encontrado");
    return;
  }
  if (!user.active || !user.passwordSetupRequired) {
    sendError(response, 409, "O cliente ja definiu sua senha ou esta desativado.");
    return;
  }
  const now = Date.now();
  for (const [key, sentAt] of activationResends) {
    if (now - sentAt >= 60_000) activationResends.delete(key);
  }
  const resendKey = `${auth.user.userId}:${user.userId}`;
  if (activationResends.has(resendKey)) {
    sendError(response, 429, "Aguarde um minuto antes de reenviar o convite.");
    return;
  }
  const invitation = createActivationToken();
  const url = activationUrl(invitation.token);
  await assertActivationEmailConfigured();
  await sendActivationEmail({ email: user.email, name: user.username, activationUrl: url, temporaryPassword: invitation.token });
  user.activationTokenHash = invitation.tokenHash;
  user.activationExpiresAt = invitation.expiresAt;
  await writeDb(db);
  activationResends.set(resendKey, now);
  sendJson(response, 200, { sent: true });
};

const handleActivateClient = async (request: IncomingMessage, response: ServerResponse, db: LocalDb) => {
  const forwardedIp = configuredPublicBaseUrl ? getHeader(request, "x-real-ip")?.trim() : undefined;
  const ip = forwardedIp && isIP(forwardedIp) ? forwardedIp : request.socket.remoteAddress ?? "unknown";
  const now = Date.now();
  for (const [key, attempt] of activationAttempts) {
    if (now - attempt.windowStartedAt >= loginWindowMs) activationAttempts.delete(key);
  }
  const attempt = activationAttempts.get(ip) ?? { count: 0, windowStartedAt: now };
  if (attempt.count >= 10) {
    sendError(response, 429, "Muitas tentativas de ativacao. Aguarde antes de tentar novamente.");
    return;
  }
  attempt.count += 1;
  activationAttempts.set(ip, attempt);
  const payload = parseClientActivation(await readJsonBody<unknown>(request));
  const tokenHash = hashActivationToken("token" in payload ? payload.token : payload.temporaryPassword);
  const user = db.users.find((candidate) => candidate.role === "CLIENT" && candidate.active &&
    candidate.passwordSetupRequired && candidate.activationTokenHash === tokenHash &&
    (!("email" in payload) || candidate.email === payload.email) &&
    (candidate.activationExpiresAt ?? 0) > now);
  if (!user) {
    sendError(response, 400, "email" in payload ? invalidFirstAccess : invalidActivationMessage);
    return;
  }
  const password = hashPassword(payload.password);
  user.passwordHash = password.hash;
  user.passwordSalt = password.salt;
  user.passwordSetupRequired = false;
  delete user.activationTokenHash;
  delete user.activationExpiresAt;
  db.sessions = db.sessions.filter((session) => session.userId !== user.userId);
  await writeDb(db);
  activationAttempts.delete(ip);
  sendJson(response, 200, { activated: true });
};

const handleListUsers = (request: IncomingMessage, response: ServerResponse, db: LocalDb, url: URL) => {
  const auth = requireAuth(request, db);
  requireRole(auth.user, "ADMIN");
  const query = parseUserListQuery(url.searchParams);
  const offset = decodeLocalUserCursor(query.nextToken, query.role);
  const filteredUsers = db.users
    .filter((user) => user.role === query.role)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.userId.localeCompare(right.userId));
  const users = filteredUsers.slice(offset, offset + query.limit).map(publicUser);
  const nextOffset = offset + users.length;

  sendJson(response, 200, {
    users,
    nextToken: nextOffset < filteredUsers.length
      ? encodeLocalUserCursor(query.role, nextOffset)
      : undefined
  });
};

const handleClientProfile = async (
  request: IncomingMessage, response: ServerResponse, db: LocalDb, userId: string
) => {
  const { user: actor } = requireAuth(request, db);
  requireRole(actor, "ADMIN");
  response.setHeader("cache-control", "no-store");
  const user = db.users.find((candidate) => candidate.userId === userId && candidate.role === "CLIENT");
  if (!user) throw new HttpError(404, "Cliente não encontrado.");

  const current = user.clientProfile ?? { profile: {}, version: 0 };
  if (request.method === "GET") {
    sendJson(response, 200, current);
    return;
  }
  const next = parseClientProfileUpdate(await readJsonBody<unknown>(request));
  if (next.version !== current.version) throw profileConflict();
  user.clientProfile = { profile: next.profile, version: current.version + 1 };
  await writeDb(db);
  sendJson(response, 200, user.clientProfile);
};

const handleListTrips = (request: IncomingMessage, response: ServerResponse, db: LocalDb) => {
  const auth = requireAuth(request, db);
  const trips = db.trips.filter((trip) => canReadTrip(db, auth.user, trip));

  sendJson(response, 200, { trips });
};

const handleUpsertTrip = async (request: IncomingMessage, response: ServerResponse, db: LocalDb) => {
  const auth = requireAuth(request, db);

  if (auth.user.role !== "ADMIN" && auth.user.role !== "SELLER") {
    sendError(response, 403, "Usuario nao pode gerenciar viagens");
    return;
  }

  const input = await readJsonBody<Partial<LocalTrip> & { expectedUpdatedAt?: string }>(request);
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new HttpError(400, "Informe os dados da viagem.");
  }
  const identity = z.object({ tripId: z.string().min(1).max(100).optional(), title: z.string().max(180).optional(), destination: z.string().max(180), clientId: z.string().max(100).optional(), buyerContactId: z.string().max(100).optional(), clientName: z.string().max(160).optional(), sellerId: z.string().min(1).max(100).optional(), startDate: z.string(), endDate: z.string(), status: z.enum(["DRAFT", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "BLOCKED"]).optional(), expectedUpdatedAt: z.string().optional() }).safeParse(input);
  if (!identity.success) throw new HttpError(400, "Confira o destino, as datas, o cliente e a situação da viagem.");
  const { expectedUpdatedAt, routeLegs: requestedRoute, ...body } = input;
  const originResult = z.string().trim().min(1).max(180).optional().safeParse(body.origin);
  if (!originResult.success) throw new HttpError(400, "Informe um local de partida válido, com até 180 caracteres.");
  const touristDestinationsResult =
    body.touristDestinations === undefined
      ? undefined
      : touristDestinationsSchema.safeParse(body.touristDestinations);

  if (touristDestinationsResult && !touristDestinationsResult.success) {
    sendError(response, 400, "Destinos turísticos inválidos.");
    return;
  }

  const destination = body.destination?.trim();
  const title = body.title?.trim() || (destination ? `Viagem para ${destination}` : "");
  const clientId = body.clientId?.trim();
  const startDate = body.startDate?.trim();
  const endDate = body.endDate?.trim();
  const status = body.status ?? "DRAFT";

  const contact = body.buyerContactId ? db.crm.contacts.find((contact) => contact.contactId === body.buyerContactId && (auth.user.role === "ADMIN" || db.crm.opportunities.some((opportunity) => opportunity.contactId === contact.contactId && opportunity.ownerId === auth.user.userId))) : undefined;
  if (body.buyerContactId && !contact) throw new HttpError(400, "Contato comprador indisponível para esta carteira.");
  if (contact?.clientId && clientId && clientId !== contact.clientId) throw new HttpError(400, "O comprador e o cliente do portal devem corresponder.");
  if (!destination || !title || (!clientId && !contact) || !startDate || !endDate) {
    sendError(response, 400, "Informe destino, titulo, cliente, inicio e fim");
    return;
  }

  const tripId = body.tripId || randomUUID();
  validateTripPeriod(startDate, endDate);
  const existingIndex = db.trips.findIndex((trip) => trip.tripId === tripId);
  const existingTrip = existingIndex >= 0 ? db.trips[existingIndex] : undefined;

  if (body.tripId && !existingTrip) throw new HttpError(404, "Viagem não encontrada.");
  if (existingTrip && !canManageTrip(auth.user, existingTrip)) {
    sendError(response, 403, "Usuario nao pode alterar esta viagem");
    return;
  }

  if (auth.user.role === "SELLER" && existingTrip && existingTrip.clientId !== clientId) {
    sendError(response, 403, "Vendedor nao pode trocar o cliente associado a uma viagem");
    return;
  }

  if (
    auth.user.role === "SELLER" &&
    !existingTrip &&
    !contact &&
    !db.trips.some((trip) => trip.sellerId === auth.user.userId && trip.clientId === clientId)
  ) {
    sendError(response, 403, "Vendedor so pode criar viagens para clientes da propria carteira");
    return;
  }

  if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== existingTrip?.updatedAt) {
    throw tripEditConflict();
  }
  const previousRoute = existingTrip?.routeLegs ?? [];
  const periodChanged = existingTrip && (existingTrip.startDate !== startDate || existingTrip.endDate !== endDate);
  const routeLegs = requestedRoute !== undefined || periodChanged
    ? parseTripRoute(requestedRoute === undefined ? previousRoute : requestedRoute, startDate, endDate, previousRoute)
    : previousRoute;
  if (auth.user.role === "ADMIN" && touristDestinationsResult?.data) {
    validateTouristCoordinates(touristDestinationsResult.data, existingTrip?.touristDestinations);
  }

  const now = nextTripUpdateTime(existingTrip?.updatedAt);
  const imageKey = body.destinationImageKey ?? body.imageKey ?? existingTrip?.imageKey ?? inferImageKey({ destination, title });
  const sellerId = auth.user.role === "SELLER" ? auth.user.userId : body.sellerId ?? existingTrip?.sellerId;
  const trip: LocalTrip = {
    ...existingTrip,
    ...body,
    tripId,
    title,
    destination,
    origin: originResult.data ?? existingTrip?.origin,
    routeLegs,
    touristDestinations:
      auth.user.role === "ADMIN"
        ? touristDestinationsResult?.data ?? existingTrip?.touristDestinations ?? []
        : existingTrip?.touristDestinations ?? [],
    destinationImageKey: imageKey,
    imageKey,
    startDate,
    endDate,
    status,
    clientId: clientId || contact?.clientId || "",
    clientName: body.clientName ?? existingTrip?.clientName,
    sellerId,
    createdAt: existingTrip?.createdAt ?? now,
    updatedAt: now
  };

  reconcileTripUpdate(db, auth.user, existingTrip, trip);
  if (existingIndex >= 0) {
    db.trips[existingIndex] = trip;
  } else {
    db.trips.unshift(trip);
  }

  await writeDb(db);
  sendJson(response, existingTrip ? 200 : 201, { trip });
};

const getTripOr404 = (db: LocalDb, tripId: string) => {
  const trip = db.trips.find((candidate) => candidate.tripId === tripId);

  if (!trip) {
    throw Object.assign(new Error("Viagem nao encontrada"), { statusCode: 404 });
  }

  return trip;
};

const handleCreateItinerary = async (
  request: IncomingMessage,
  response: ServerResponse,
  db: LocalDb,
  tripId: string
) => {
  const auth = requireAuth(request, db);
  const trip = getTripOr404(db, tripId);
  const canCreate =
    auth.user.role === "ADMIN" ||
    (auth.user.role === "SELLER" && trip.sellerId === auth.user.userId) ||
    (auth.user.role === "CLIENT" && canReadTrip(db, auth.user, trip));

  if (!canCreate) {
    sendError(response, 403, "Usuario nao pode criar roteiro para esta viagem");
    return;
  }

  if (!mutableTripStatuses.includes(trip.status)) {
    sendError(response, 409, `Viagem com status ${trip.status} nao permite alteracao de roteiro`);
    return;
  }

  const parsedBody = createItinerarySchema.safeParse(await readJsonBody<unknown>(request));
  if (!parsedBody.success) {
    sendError(response, 400, "Payload de roteiro invalido", parsedBody.error.flatten());
    return;
  }

  const payload = parsedBody.data;
  const documents = payload.documentIds.map((documentId) =>
    db.documents.find((document) => document.tripId === tripId && document.documentId === documentId)
  );
  const missingDocumentIds = payload.documentIds.filter((_, index) => !documents[index]);
  if (missingDocumentIds.length > 0) {
    sendError(response, 400, "Alguns documentos nao pertencem a esta viagem", { missingIds: missingDocumentIds });
    return;
  }
  if (documents.some((document) => document && !canReadDocument(db, auth.user, document))) throw new HttpError(403, "O roteiro não pode incluir documentos de outros participantes.");

  const now = new Date().toISOString();
  const itineraryId = randomUUID();
  const itinerary: LocalItinerary = {
    itineraryId,
    tripId,
    title: payload.title,
    days: payload.days,
    documentRefs: documents.flatMap((document) => document ? [{
      documentId: document.documentId,
      fileName: document.fileName,
      s3Bucket: "local",
      s3Key: `documents/${document.documentId}.pdf`,
      contentType: document.contentType
    }] : []),
    createdByUserId: auth.user.userId,
    status: "ACTIVE",
    createdAt: now,
    updatedAt: now
  };

  db.itineraries.unshift(itinerary);
  trip.updatedAt = now;
  await writeDb(db);

  sendJson(response, 201, {
    itineraryId,
    tripId,
    title: itinerary.title,
    status: itinerary.status,
    documentRefs: itinerary.documentRefs,
    createdAt: now
  });
};

const handleListDocuments = (request: IncomingMessage, response: ServerResponse, db: LocalDb, tripId: string) => {
  const auth = requireAuth(request, db);
  const trip = getTripOr404(db, tripId);

  if (!canReadTrip(db, auth.user, trip)) {
    sendError(response, 403, "Usuario nao pode acessar esta viagem");
    return;
  }

  sendJson(response, 200, {
    documents: db.documents.filter((document) => document.tripId === tripId && canReadDocument(db, auth.user, document) && (auth.user.role !== "CLIENT" || document.status === "AVAILABLE")).map(publicDocument)
  });
};

const handleCreateUploadUrl = async (
  request: IncomingMessage,
  response: ServerResponse,
  db: LocalDb,
  tripId: string
) => {
  const auth = requireAuth(request, db);
  const trip = getTripOr404(db, tripId);

  if (!canManageTrip(auth.user, trip)) {
    sendError(response, 403, "Usuario nao pode gerenciar documentos desta viagem");
    return;
  }

  const parsedBody = createDocumentUploadSchema.safeParse(await readJsonBody<unknown>(request));
  if (!parsedBody.success) {
    sendError(response, 400, "Informe um PDF valido com tamanho entre 1 byte e 25 MiB", parsedBody.error.flatten());
    return;
  }
  const body = parsedBody.data;

  if (body.audience === "PARTICIPANTS" && (!body.participantIds.length || body.participantIds.some((participantId) => !db.office.participants.some((participant) => participant.participantId === participantId && participant.tripId === tripId && participant.active)))) {
    throw new HttpError(400, "Escolha os participantes ativos que poderão acessar o documento.");
  }

  const now = new Date().toISOString();
  const documentId = randomUUID();
  const uploadId = randomUUID();
  const document: LocalDocument = {
    documentId,
    tripId,
    fileName: sanitizePdfFileName(body.fileName),
    documentType: body.documentType ?? "OTHER",
    contentType: "application/pdf",
    sizeBytes: body.sizeBytes ?? 0,
    status: "PENDING_UPLOAD",
    createdAt: now,
    updatedAt: now,
    createdByUserId: auth.user.userId,
    audience: body.audience,
    participantIds: body.audience === "PARTICIPANTS" ? body.participantIds : []
  };

  db.documents.unshift(document);
  db.uploads.push({
    uploadId,
    documentId,
    tripId,
    expiresAt: Date.now() + transientTokenTtlMs
  });
  await writeDb(db);

  sendJson(response, 201, {
    document: publicDocument(document),
    upload: {
      method: "POST",
      url: `${getBaseUrl()}/uploads/${uploadId}`,
      expiresAt: new Date(Date.now() + transientTokenTtlMs).toISOString(),
      fields: {}
    }
  });
};

export const extractMultipartPdf = (body: Buffer, contentType: string | undefined) => {
  const boundaryMatch = contentType?.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  const boundaryValue = boundaryMatch?.[1] ?? boundaryMatch?.[2]?.trim();
  if (!boundaryValue) return undefined;

  const boundary = Buffer.from(`--${boundaryValue}`);
  const separator = Buffer.from("\r\n\r\n");
  let partStart = body.indexOf(boundary);

  while (partStart >= 0) {
    const headerStart = partStart + boundary.length + 2;
    const headersEnd = body.indexOf(separator, headerStart);
    if (headersEnd < 0) return undefined;

    const headers = body.subarray(headerStart, headersEnd).toString("utf8");
    const nextBoundary = body.indexOf(boundary, headersEnd + separator.length);
    if (nextBoundary < 0) return undefined;

    if (/content-disposition:\s*form-data;[^\r\n]*name="file"/i.test(headers)) {
      const partContentType = headers.match(/content-type:\s*([^\r\n]+)/i)?.[1]?.trim().toLowerCase();
      if (partContentType !== "application/pdf") return undefined;
      const contentEnd = nextBoundary >= 2 && body.subarray(nextBoundary - 2, nextBoundary).equals(Buffer.from("\r\n"))
        ? nextBoundary - 2
        : nextBoundary;
      return body.subarray(headersEnd + separator.length, contentEnd);
    }

    partStart = nextBoundary;
  }

  return undefined;
};

export const isPdfFile = (body: Buffer) => {
  const headerWindow = body.subarray(0, Math.min(body.length, 1024)).toString("latin1");
  const footerWindow = body.subarray(Math.max(0, body.length - 2048)).toString("latin1").trimEnd();
  return headerWindow.includes("%PDF-") && footerWindow.endsWith("%%EOF");
};

const handleUpload = async (request: IncomingMessage, response: ServerResponse, db: LocalDb, uploadId: string) => {
  const upload = db.uploads.find((candidate) => candidate.uploadId === uploadId && candidate.expiresAt > Date.now());

  if (!upload) {
    sendError(response, 404, "Upload expirado ou invalido");
    return;
  }

  const document = db.documents.find((candidate) => candidate.documentId === upload.documentId);

  if (!document) {
    sendError(response, 404, "Documento nao encontrado");
    return;
  }

  const requestContentType = getHeader(request, "content-type");
  let buffer: Buffer;
  if (request.method === "PUT" && requestContentType?.split(";")[0].trim().toLowerCase() === "application/pdf") {
    buffer = await readBodyBuffer(request, pdfUploadMaxBytes);
  } else if (request.method === "POST" && requestContentType?.toLowerCase().startsWith("multipart/form-data")) {
    const multipartBody = await readBodyBuffer(request, pdfUploadMaxBytes + 128 * 1024);
    const pdf = extractMultipartPdf(multipartBody, requestContentType);
    if (!pdf) {
      sendError(response, 400, "Envie um arquivo PDF no campo file");
      return;
    }
    buffer = pdf;
  } else {
    sendError(response, 415, "O envio precisa usar PUT application/pdf ou POST multipart/form-data");
    return;
  }

  if (
    buffer.length === 0 ||
    buffer.length > pdfUploadMaxBytes ||
    (document.sizeBytes > 0 && buffer.length !== document.sizeBytes)
  ) {
    sendError(response, 400, "O tamanho do arquivo enviado difere do tamanho informado");
    return;
  }
  const localPath = join(uploadsDir, `${document.documentId}.pdf`);

  if (postgres) {
    pendingFiles.set(db, [{ documentId: document.documentId, content: buffer }]);
    delete document.localPath;
  } else {
    await writeFile(localPath, buffer);
    document.localPath = localPath;
  }
  document.sizeBytes = buffer.length;
  document.updatedAt = new Date().toISOString();
  db.uploads = db.uploads.filter((candidate) => candidate.uploadId !== uploadId);
  await writeDb(db);
  sendJson(response, 200, { document: publicDocument(document) });
};

const handleUpdateDocumentStatus = async (
  request: IncomingMessage,
  response: ServerResponse,
  db: LocalDb,
  tripId: string,
  documentId: string
) => {
  const auth = requireAuth(request, db);
  const trip = getTripOr404(db, tripId);
  if (!canManageTrip(auth.user, trip)) {
    sendError(response, 403, "Usuario nao pode gerenciar documentos desta viagem");
    return;
  }

  const parsedBody = updateDocumentStatusSchema.safeParse(await readJsonBody<unknown>(request));
  if (!parsedBody.success) {
    sendError(response, 400, "Status de documento invalido", parsedBody.error.flatten());
    return;
  }

  const document = db.documents.find((candidate) => candidate.tripId === tripId && candidate.documentId === documentId);
  if (!document) {
    sendError(response, 404, "Documento nao encontrado");
    return;
  }

  const { status } = parsedBody.data;
  if (status === "ARCHIVED" && auth.user.role !== "ADMIN") {
    sendError(response, 403, "Somente administradores podem arquivar documentos");
    return;
  }
  if (status === "AVAILABLE" && (requireDocumentReview || db.office.publishedSettings.requireDocumentReview) && auth.user.role !== "ADMIN") {
    sendError(response, 403, "A liberacao de documentos pendentes exige um administrador");
    return;
  }

  if (status === "AVAILABLE") {
    const pdf = await documentContent(document);
    if (!pdf) {
      sendError(response, 409, "O arquivo ainda nao foi enviado");
      return;
    }
    if (!isPdfFile(pdf)) {
      sendError(response, 415, "O arquivo enviado nao e um PDF valido");
      return;
    }
  }

  document.status = status;
  document.updatedAt = new Date().toISOString();
  await writeDb(db);
  sendJson(response, 200, { document: publicDocument(document) });
};

const handleUpdateTripTravelDetails = async (
  request: IncomingMessage,
  response: ServerResponse,
  db: LocalDb,
  tripId: string,
  documentId: string
) => {
  const auth = requireAuth(request, db);
  const trip = getTripOr404(db, tripId);
  if (!canManageTrip(auth.user, trip)) {
    sendError(response, 403, "Usuario nao pode atualizar os dados desta viagem");
    return;
  }

  const parsedRequest = updateTripTravelDetailsSchema.safeParse(await readJsonBody<unknown>(request));
  if (!parsedRequest.success) {
    sendError(response, 400, "Dados extraidos invalidos", parsedRequest.error.flatten());
    return;
  }

  const { documentType, fields: rawFields } = parsedRequest.data;
  const document = db.documents.find((candidate) => candidate.tripId === tripId && candidate.documentId === documentId);
  if (!document) {
    sendError(response, 404, "Documento nao encontrado");
    return;
  }
  if (document.status !== "AVAILABLE" || document.documentType !== documentType) {
    sendError(response, 409, "O documento precisa estar liberado e corresponder ao servico selecionado");
    return;
  }

  const fieldsResult = travelDetailsSchemaFor(documentType, rawFields);
  if (!fieldsResult.success) {
    sendError(response, 400, "Dados extraidos invalidos", fieldsResult.error);
    return;
  }
  const fields = fieldsResult.data;
  if (Object.keys(fields).length === 0) {
    sendError(response, 400, "Nenhuma informacao foi reconhecida no documento");
    return;
  }

  Object.assign(trip, fields, { updatedAt: new Date().toISOString() });
  await writeDb(db);
  sendJson(response, 200, { trip });
};

const travelDetailsSchemaFor = (documentType: TravelDocumentType, fields: unknown) => {
  try {
    return { success: true as const, data: parseTravelDetails(documentType, fields) };
  } catch (error) {
    return { success: false as const, error: error instanceof z.ZodError ? error.flatten() : undefined };
  }
};

const handleCreateDownloadUrl = async (
  request: IncomingMessage,
  response: ServerResponse,
  db: LocalDb,
  tripId: string,
  documentId: string
) => {
  const auth = requireAuth(request, db);
  await readJsonBody<unknown>(request);
  const trip = getTripOr404(db, tripId);

  if (!canReadTrip(db, auth.user, trip)) {
    sendError(response, 403, "Usuario nao pode acessar esta viagem");
    return;
  }

  const document = db.documents.find((candidate) => candidate.tripId === tripId && candidate.documentId === documentId);

  if (!document) {
    sendError(response, 404, "Documento nao encontrado");
    return;
  }

  if (!canReadDocument(db, auth.user, document)) throw new HttpError(403, "Este documento está restrito aos participantes autorizados.");

  if (document.status !== "AVAILABLE") {
    sendError(response, 409, "Documento nao esta liberado para download");
    return;
  }

  const downloadId = randomUUID();
  const expiresAt = Date.now() + transientTokenTtlMs;
  db.downloads.push({ downloadId, documentId, expiresAt });
  await writeDb(db);

  sendJson(response, 200, {
    document: publicDocument(document),
    download: {
      method: "GET",
      url: `${getBaseUrl()}/downloads/${downloadId}`,
      expiresAt: new Date(expiresAt).toISOString()
    }
  });
};

const handleDownload = async (_request: IncomingMessage, response: ServerResponse, db: LocalDb, downloadId: string) => {
  const download = db.downloads.find(
    (candidate) => candidate.downloadId === downloadId && candidate.expiresAt > Date.now()
  );
  const document = download
    ? db.documents.find((candidate) => candidate.documentId === download.documentId)
    : undefined;

  if (!download || !document) {
    sendError(response, 404, "Download expirado ou documento nao encontrado");
    return;
  }

  if (document.status !== "AVAILABLE") {
    sendError(response, 404, "Download expirado ou documento indisponivel");
    return;
  }

  const content = await documentContent(document);
  if (!content) {
    sendError(response, 404, "Download expirado ou documento nao encontrado");
    return;
  }

  response.writeHead(200, {
    ...corsHeaders,
    "content-type": document.contentType,
    "content-disposition": `attachment; filename="${document.fileName.replaceAll("\"", "_")}"`
  });
  response.end(content);
};

const handleDeleteDocument = async (
  request: IncomingMessage,
  response: ServerResponse,
  db: LocalDb,
  tripId: string,
  documentId: string
) => {
  const auth = requireAuth(request, db);
  const trip = getTripOr404(db, tripId);

  if (!canManageTrip(auth.user, trip)) {
    sendError(response, 403, "Usuario nao pode excluir documentos desta viagem");
    return;
  }

  const document = db.documents.find((candidate) => candidate.tripId === tripId && candidate.documentId === documentId);

  if (!document) {
    sendError(response, 404, "Documento nao encontrado");
    return;
  }

  db.documents = db.documents.filter((candidate) => candidate.documentId !== documentId);
  db.uploads = db.uploads.filter((candidate) => candidate.documentId !== documentId);
  db.downloads = db.downloads.filter((candidate) => candidate.documentId !== documentId);
  if (postgres) pendingFiles.set(db, [{ documentId, content: null }]);
  await writeDb(db);

  if (!postgres && document.localPath && existsSync(document.localPath)) {
    await unlink(document.localPath);
  }

  sendJson(response, 200, { documentId });
};

const notFound = (response: ServerResponse) => sendError(response, 404, "Rota nao encontrada");

const contentTypes: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp"
};

const getContentType = (filePath: string) => {
  const extension = filePath.match(/\.[a-z0-9]+$/i)?.[0]?.toLowerCase() ?? "";
  return contentTypes[extension] ?? "application/octet-stream";
};

const serveStaticWeb = async (url: URL, response: ServerResponse) => {
  let filePath = resolve(webDistDir, `.${decodeURIComponent(url.pathname)}`);
  const relativePath = relative(webDistDir, filePath);

  if (relativePath === ".." || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
    notFound(response);
    return;
  }

  try {
    const fileStat = existsSync(filePath) ? await stat(filePath) : null;

    if (!fileStat || fileStat.isDirectory()) {
      filePath = join(webDistDir, "index.html");
    }

    const file = await readFile(filePath);
    response.writeHead(200, {
      ...corsHeaders,
      "content-type": getContentType(filePath)
    });
    response.end(file);
  } catch {
    notFound(response);
  }
};

export const server = createServer(async (request, response) => {
  const requestId = randomUUID();
  let releaseWriteLock: (() => void) | undefined;

  try {
    const requestOrigin = getHeader(request, "origin");
    if (requestOrigin && localCorsOrigins.has(requestOrigin)) {
      response.setHeader("access-control-allow-origin", requestOrigin);
    }

    if (request.method === "OPTIONS") {
      response.writeHead(204, corsHeaders);
      response.end();
      return;
    }

    const url = new URL(request.url ?? "/", `http://${getHeader(request, "host") ?? "localhost"}`);
    const pathParts = url.pathname.split("/").filter(Boolean);

    if (request.method === "GET" && url.pathname === "/health") {
      if (postgres) {
        try { await postgres.check(); }
        catch {
          sendError(response, 503, "Banco de dados indisponivel", undefined, requestId);
          return;
        }
      }
      sendJson(response, 200, { status: "ok" });
      return;
    }

    if (requestWrites.has(request.method ?? "")) {
      releaseWriteLock = await acquireDatabaseWriteLock();
    }

    const db = await readDb();

    if (request.method === "GET" && url.pathname === "/agency") {
      response.setHeader("cache-control", "no-store");
      sendJson(response, 200, publicAgency(db.office.publishedSettings));
      return;
    }
    if (request.method === "POST" && url.pathname === "/public/action") {
      const result = publicAction(db, await readJsonBody<unknown>(request));
      await writeDb(db);
      response.setHeader("cache-control", "no-store");
      sendJson(response, 200, result);
      return;
    }
    if (pathParts[0] === "office") {
      const { user: actor } = requireAuth(request, db);
      assertCrmActor(actor);
      response.setHeader("cache-control", "no-store");
      if (request.method === "GET" && pathParts.length === 1) {
        sendJson(response, 200, officeSnapshot(db, actor));
        return;
      }
      if (request.method === "POST" && pathParts.length === 2 && pathParts[1] === "commands") {
        const result = applyOfficeCommand(db, actor, await readJsonBody<unknown>(request));
        if (result.result.revokeDownloads && result.result.tripId) {
          const affected = new Set(db.documents.filter((document) => document.tripId === result.result.tripId).map((document) => document.documentId));
          db.downloads = db.downloads.filter((download) => !affected.has(download.documentId));
        }
        await writeDb(db);
        sendJson(response, 200, result);
        return;
      }
      notFound(response);
      return;
    }
    if (pathParts[0] === "notifications") {
      const { user: actor } = requireAuth(request, db);
      response.setHeader("cache-control", "no-store");
      if (request.method === "GET" && pathParts.length === 1) {
        sendJson(response, 200, { notifications: db.office.notifications.filter((item) => item.userId === actor.userId) });
        return;
      }
      if (request.method === "POST" && url.pathname === "/notifications/read") {
        const body = z.strictObject({ notificationId: z.string().max(100).optional(), all: z.boolean().optional() }).safeParse(await readJsonBody<unknown>(request));
        if (!body.success) throw new HttpError(400, "Informe a notificação a marcar como lida.");
        for (const notification of db.office.notifications.filter((item) => item.userId === actor.userId && (body.data.all || item.notificationId === body.data.notificationId))) notification.readAt ??= new Date().toISOString();
        await writeDb(db);
        sendJson(response, 200, { updated: true });
        return;
      }
      notFound(response);
      return;
    }
    if (pathParts[0] === "trips" && pathParts[1] && ["experience", "checklist", "survey"].includes(pathParts[2] ?? "")) {
      const { user: actor } = requireAuth(request, db);
      response.setHeader("cache-control", "no-store");
      if (request.method === "GET" && pathParts.length === 3 && pathParts[2] === "experience") {
        sendJson(response, 200, travelerExperience(db, actor, pathParts[1]));
        return;
      }
      if (request.method === "POST" && pathParts.length === 3 && pathParts[2] === "checklist") {
        const checklist = saveTravelerChecklist(db, actor, pathParts[1], await readJsonBody<unknown>(request));
        await writeDb(db);
        sendJson(response, 200, checklist);
        return;
      }
      if (request.method === "POST" && pathParts.length === 4 && pathParts[2] === "survey") {
        const result = respondAsTraveler(db, actor, pathParts[1], pathParts[3], await readJsonBody<unknown>(request));
        await writeDb(db);
        sendJson(response, 200, result);
        return;
      }
      notFound(response);
      return;
    }

    if (pathParts[0] === "crm") {
      const { user: actor } = requireAuth(request, db);
      assertCrmActor(actor);
      response.setHeader("cache-control", "no-store");
      if (request.method === "GET" && pathParts.length === 1) {
        sendJson(response, 200, crmSnapshot(db.crm, actor, db));
        return;
      }
      if (request.method === "POST" && pathParts.length === 2 && pathParts[1] === "opportunities") {
        const opportunity = createCrmOpportunity(db.crm, actor, db, await readJsonBody<unknown>(request));
        await writeDb(db);
        sendJson(response, 201, { opportunity });
        return;
      }
      if (request.method === "PUT" && pathParts.length === 3 && pathParts[1] === "opportunities") {
        const opportunity = updateCrmOpportunity(db.crm, actor, db, pathParts[2], await readJsonBody<unknown>(request));
        await writeDb(db);
        sendJson(response, 200, { opportunity });
        return;
      }
      if (request.method === "POST" && pathParts.length === 2 && pathParts[1] === "tasks") {
        const task = createCrmTask(db.crm, actor, await readJsonBody<unknown>(request));
        await writeDb(db);
        sendJson(response, 201, { task });
        return;
      }
      if (request.method === "PUT" && pathParts.length === 3 && pathParts[1] === "tasks") {
        const task = updateCrmTask(db.crm, actor, pathParts[2], await readJsonBody<unknown>(request));
        await writeDb(db);
        sendJson(response, 200, { task });
        return;
      }
      notFound(response);
      return;
    }

    if (request.method === "POST" && url.pathname === "/auth/login") {
      await handleAuthLogin(request, response, db);
      return;
    }

    if (request.method === "POST" && url.pathname === "/auth/activate") {
      await handleActivateClient(request, response, db);
      return;
    }

    if (request.method === "POST" && url.pathname === "/auth/logout") {
      await handleAuthLogout(request, response, db);
      return;
    }

    if (request.method === "POST" && url.pathname === "/users") {
      await handleCreateUser(request, response, db);
      return;
    }

    if (request.method === "GET" && url.pathname === "/users") {
      handleListUsers(request, response, db, url);
      return;
    }

    if (request.method === "POST" && pathParts[0] === "users" && pathParts[2] === "activation-email" && pathParts.length === 3) {
      await handleResendActivation(request, response, db, pathParts[1]);
      return;
    }

    if ((request.method === "GET" || request.method === "PUT") && pathParts[0] === "users" && pathParts[2] === "profile" && pathParts.length === 3) {
      await handleClientProfile(request, response, db, pathParts[1]);
      return;
    }

    if (request.method === "GET" && url.pathname === "/trips") {
      handleListTrips(request, response, db);
      return;
    }

    if (request.method === "POST" && url.pathname === "/trips") {
      await handleUpsertTrip(request, response, db);
      return;
    }

    if (
      request.method === "POST" &&
      pathParts[0] === "trips" &&
      pathParts[2] === "itineraries" &&
      pathParts.length === 3
    ) {
      await handleCreateItinerary(request, response, db, pathParts[1]);
      return;
    }

    if (request.method === "GET" && pathParts[0] === "trips" && pathParts[2] === "documents" && pathParts.length === 3) {
      handleListDocuments(request, response, db, pathParts[1]);
      return;
    }

    if (
      request.method === "POST" &&
      pathParts[0] === "trips" &&
      pathParts[2] === "documents" &&
      pathParts[3] === "upload-url" &&
      pathParts.length === 4
    ) {
      await handleCreateUploadUrl(request, response, db, pathParts[1]);
      return;
    }

    if (
      request.method === "POST" &&
      pathParts[0] === "trips" &&
      pathParts[2] === "documents" &&
      pathParts[4] === "extracted-details" &&
      pathParts.length === 5
    ) {
      await handleUpdateTripTravelDetails(request, response, db, pathParts[1], pathParts[3]);
      return;
    }

    if (
      request.method === "POST" &&
      pathParts[0] === "trips" &&
      pathParts[2] === "documents" &&
      pathParts[4] === "download-url" &&
      pathParts.length === 5
    ) {
      await handleCreateDownloadUrl(request, response, db, pathParts[1], pathParts[3]);
      return;
    }

    if (
      request.method === "POST" &&
      pathParts[0] === "trips" &&
      pathParts[2] === "documents" &&
      pathParts[4] === "status" &&
      pathParts.length === 5
    ) {
      await handleUpdateDocumentStatus(request, response, db, pathParts[1], pathParts[3]);
      return;
    }

    if (
      request.method === "DELETE" &&
      pathParts[0] === "trips" &&
      pathParts[2] === "documents" &&
      pathParts.length === 4
    ) {
      await handleDeleteDocument(request, response, db, pathParts[1], pathParts[3]);
      return;
    }

    if ((request.method === "PUT" || request.method === "POST") && pathParts[0] === "uploads" && pathParts.length === 2) {
      await handleUpload(request, response, db, pathParts[1]);
      return;
    }

    if (request.method === "GET" && pathParts[0] === "downloads" && pathParts.length === 2) {
      await handleDownload(request, response, db, pathParts[1]);
      return;
    }

    if (request.method === "GET") {
      await serveStaticWeb(url, response);
      return;
    }

    notFound(response);
  } catch (error) {
    const statusCode =
      typeof error === "object" && error !== null && "statusCode" in error
        ? Number(error.statusCode)
        : 500;
    const message = error instanceof HttpError
      ? error.message
      : statusCode >= 500 ? "Erro interno" : error instanceof Error ? error.message : "Erro interno";

    if (statusCode >= 500) {
      console.error("API request failed", { requestId, name: error instanceof Error ? error.name : "Error" });
    }

    sendError(response, Number.isFinite(statusCode) ? statusCode : 500, message, undefined, requestId);
  } finally {
    releaseWriteLock?.();
  }
});

export const startLocalServer = async () => {
  await ensureStorage();
  await new Promise<void>((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(port, host, () => {
      server.off("error", rejectListen);
      resolveListen();
    });
  });

  const address = server.address();
  const actualPort = address && typeof address === "object" ? address.port : port;
  console.log(`Casa Forte local API running on http://${host}:${actualPort}`);
  console.log(`Storage: ${postgres ? "PostgreSQL, including PDFs" : "local JSON and PDFs"}`);
  if (configuredPublicBaseUrl) {
    console.log(`Public base URL: ${configuredPublicBaseUrl}`);
  }
  const tick = async () => {
    const release = await acquireDatabaseWriteLock();
    try {
      const db = await readDb();
      if (runOfficeAutomations(db).changed) await writeDb(db);
    } catch { console.error("Falha nas rotinas de acompanhamento. A proxima execucao tentara novamente."); }
    finally { release(); }
  };
  await tick();
  const timer = setInterval(() => { void tick(); }, 60_000);
  timer.unref();
  server.once("close", () => clearInterval(timer));
  if (postgres) server.once("close", () => { void postgres.close().catch(() => console.error("Could not close PostgreSQL pool.")); });
  return server;
};

const invokedFile = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invokedFile) {
  try { await startLocalServer(); }
  catch (error) {
    // Connection errors can contain database credentials. Print only setup errors
    // written by this application; driver failures get a generic diagnostic.
    const message = error instanceof Error && !('code' in error) ? error.message : "Could not initialize PostgreSQL. Check DATABASE_URL and database availability.";
    console.error(message);
    await postgres?.close();
    process.exitCode = 1;
  }
}
