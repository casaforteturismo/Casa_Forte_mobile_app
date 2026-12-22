import { resolve } from "node:path";
import { createPostgresStore } from "./postgres.js";
import { importLocalData } from "./importLocal.js";

const command = process.argv[2];
if (!["migrate", "check", "import-local"].includes(command)) {
  console.error("Use db:migrate, db:check or db:import-local.");
  process.exitCode = 1;
} else {
  const connectionString = (process.env.DATABASE_DIRECT_URL || process.env.DATABASE_URL)?.trim();
  if (!connectionString) {
    console.error("Configure DATABASE_URL in the backend .env file first.");
    process.exitCode = 1;
  } else {
    const store = createPostgresStore(connectionString);
    try {
      await store.migrate();
      if (command === "import-local") {
        const sourceDir = resolve(process.env.LOCAL_DATA_DIR ?? "../local-data");
        if (await store.hasState()) throw new Error("The Neon database already contains application data. Import cancelled without replacing it.");
        const result = await importLocalData(store, sourceDir);
        console.log(`Imported ${result.users} users, ${result.trips} trips and ${result.documents} PDFs. Local files were preserved.`);
      } else {
        await store.check();
        console.log(command === "migrate" ? "PostgreSQL schema is up to date (version 1)." : "PostgreSQL connection and schema OK.");
      }
    } catch (error) {
      const message = error instanceof Error && !("code" in error) ? error.message : "Database operation failed. Check the Neon connection, permissions and local files. No credentials were logged.";
      console.error(message);
      process.exitCode = 1;
    } finally { await store.close(); }
  }
}
