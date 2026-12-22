import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, resolve, sep } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

export async function startCrmFixture() {
  const project = fileURLToPath(new URL("../../", import.meta.url));
  const root = await mkdtemp(resolve(tmpdir(), "casa-forte-crm-qa-"));
  const account = { email: "crm-qa@example.test", password: "LocalCrmQa#2026" };
  const { default: mailer } = await import(pathToFileURL(resolve(project, "backend/itinerary-service/node_modules/nodemailer/dist/esm/nodemailer.js")));
  const originalTransport = mailer.createTransport;
  const invitations = new Map();
  mailer.createTransport = () => ({
    async sendMail({ to: { address }, text }) {
      if (!address.endsWith("@example.test")) throw new Error("QA accepts example.test mailboxes only.");
      invitations.set(address, text.match(/Senha temporária: ([^\s]+)/)?.[1]);
      return { accepted: [address], rejected: [] };
    },
    close() {},
  });
  delete process.env.SMTP_CONFIG_SECRET_ID;
  // A QA process must never inherit the live Neon connection or public URL.
  delete process.env.DATABASE_URL;
  delete process.env.DATABASE_DIRECT_URL;
  delete process.env.LOCAL_PUBLIC_BASE_URL;
  Object.assign(process.env, {
    LOCAL_API_HOST: "127.0.0.1", LOCAL_API_PORT: "0", LOCAL_DATA_DIR: root,
    LOCAL_WEB_DIR: resolve(project, "web/dist"), LOCAL_BOOTSTRAP_ADMIN_EMAIL: account.email,
    LOCAL_BOOTSTRAP_ADMIN_PASSWORD: account.password, CLIENT_ACTIVATION_BASE_URL: "https://portal.example.test",
    SMTP_HOST: "127.0.0.1", SMTP_PORT: "2525", SMTP_SECURE: "false",
    SMTP_USER: "qa", SMTP_PASSWORD: "qa", MAIL_FROM: "convites@example.test",
  });
  let server;
  const cleanup = async () => {
    try {
      if (server?.listening) await new Promise((done, reject) => server.close((error) => error ? reject(error) : done()));
    } finally {
      mailer.createTransport = originalTransport;
      const absoluteRoot = resolve(root);
      if (!absoluteRoot.startsWith(`${resolve(tmpdir())}${sep}`) || !basename(absoluteRoot).startsWith("casa-forte-crm-qa-")) throw new Error("Unexpected QA data directory.");
      await rm(absoluteRoot, { recursive: true, force: true });
    }
  };
  try {
    const { startLocalServer } = await import(pathToFileURL(resolve(project, "backend/itinerary-service/dist/local-server.js")));
    server = await startLocalServer();
    return { url: `http://127.0.0.1:${server.address().port}`, account, invitations, cleanup };
  } catch (error) { await cleanup(); throw error; }
}
