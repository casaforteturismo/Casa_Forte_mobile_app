import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { FileChange, PostgresStore } from "./postgres.js";

export async function importLocalData(store: PostgresStore, sourceDir: string) {
  const root = resolve(sourceDir);
  const data = JSON.parse(await readFile(join(root, "db.json"), "utf8"));
  if (!data || typeof data !== "object" || Array.isArray(data) ||
    !["users", "sessions", "trips", "documents", "uploads", "downloads"].every((key) => Array.isArray(data[key]))) {
    throw new Error("Invalid local database. Expected users, sessions, trips, documents, uploads and downloads arrays.");
  }
  // Upgrade legacy session records without retaining bearer tokens in Neon.
  data.sessions = data.sessions.flatMap((session: { token?: string; tokenHash?: string; userId: string; expiresAt: number }) => {
    const tokenHash = session.tokenHash ?? (session.token ? createHash("sha256").update(session.token).digest("hex") : undefined);
    return tokenHash ? [{ tokenHash, userId: session.userId, expiresAt: session.expiresAt }] : [];
  });
  const documents = data.documents.map((document: Record<string, unknown>) => ({ ...document }));
  for (const document of data.documents) delete document.localPath;
  let importedFiles = 0;
  async function* files(): AsyncGenerator<FileChange> {
    for (const document of documents) {
      // Pending uploads do not have a localPath yet. Every completed upload must
      // be present; a missing PDF aborts the entire import instead of losing it.
      if (!document.localPath && document.status !== "AVAILABLE") continue;
      if (typeof document.documentId !== "string" || !/^[A-Za-z0-9_-]+$/.test(document.documentId)) {
        throw new Error("Invalid document ID in local database.");
      }
      const path = join(root, "uploads", `${document.documentId}.pdf`);
      const info = await stat(path);
      if (info.size < 1 || info.size > 25 * 1024 * 1024) throw new Error("A local PDF exceeds the supported size.");
      const content = await readFile(path);
      if (!content.subarray(0, 5).equals(Buffer.from("%PDF-"))) throw new Error("A local document is not a PDF. Import cancelled.");
      yield { documentId: document.documentId, content };
      importedFiles += 1;
    }
  }
  await store.importLocal(data, files());
  return { users: data.users.length, trips: data.trips.length, documents: importedFiles };
}
