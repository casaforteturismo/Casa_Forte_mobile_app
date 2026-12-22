import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const transport = vi.hoisted(() => ({
  sendMail: vi.fn(), close: vi.fn(), createTransport: vi.fn(), getSecretString: vi.fn()
}));
vi.mock("nodemailer", () => ({ default: { createTransport: transport.createTransport } }));
vi.mock("../src/integrations/secrets.js", () => ({ getSecretString: transport.getSecretString }));
const { sendActivationEmail, assertActivationEmailConfigured } = await import("../src/services/activationEmail.js");
const invitation = {
  email: "client@example.test", name: "Cliente",
  activationUrl: "https://portal.example.test/activate-account#token=test-token",
  temporaryPassword: "temporary-password-used-in-test"
};

describe("activation email SMTP transport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("SMTP_HOST", "smtp.example.test");
    vi.stubEnv("SMTP_PORT", "465");
    vi.stubEnv("SMTP_SECURE", "true");
    vi.stubEnv("SMTP_USER", "test-user");
    vi.stubEnv("SMTP_PASSWORD", "test-smtp-secret");
    vi.stubEnv("MAIL_FROM", "travel@example.test");
    vi.stubEnv("SMTP_CONFIG_SECRET_ID", "");
    vi.stubEnv("CLIENT_IOS_APP_URL", "");
    vi.stubEnv("CLIENT_ANDROID_APP_URL", "");
    transport.createTransport.mockReturnValue({ sendMail: transport.sendMail, close: transport.close });
    transport.sendMail.mockResolvedValue({ accepted: [invitation.email], rejected: [] });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("sends both installation links and the temporary password in the same email", async () => {
    vi.stubEnv("CLIENT_IOS_APP_URL", "https://ios.example.test/install");
    vi.stubEnv("CLIENT_ANDROID_APP_URL", "https://android.example.test/install");
    await sendActivationEmail(invitation);
    expect(transport.createTransport).toHaveBeenCalledWith(expect.objectContaining({ secure: true, logger: false, debug: false,
      tls: { rejectUnauthorized: true, minVersion: "TLSv1.2" }, disableFileAccess: true, disableUrlAccess: true }));
    const message = transport.sendMail.mock.calls[0][0];
    expect(message.text).toContain(invitation.activationUrl);
    expect(message.text).toContain(`Senha temporária: ${invitation.temporaryPassword}`);
    expect(message.text).toContain("https://ios.example.test/install");
    expect(message.text).toContain("https://android.example.test/install");
    expect(message).not.toHaveProperty("password");
    expect(transport.close).toHaveBeenCalledOnce();
  });
  it("sends the password and browser activation while the app links are unavailable", async () => {
    await assertActivationEmailConfigured();
    await sendActivationEmail(invitation);
    const message = transport.sendMail.mock.calls[0][0];
    expect(message.text).toContain(invitation.temporaryPassword);
    expect(message.text).toContain(invitation.activationUrl);
    expect(message.text).not.toContain("Instale o app");
  });
  it("requires STARTTLS on the submission port", async () => {
    vi.stubEnv("SMTP_PORT", "587"); vi.stubEnv("SMTP_SECURE", "false");
    await sendActivationEmail(invitation);
    expect(transport.createTransport).toHaveBeenCalledWith(expect.objectContaining({ secure: false, requireTLS: true }));
  });
  it("fails closed when required configuration is missing or insecure", async () => {
    vi.stubEnv("SMTP_PASSWORD", "");
    await expect(assertActivationEmailConfigured()).rejects.toMatchObject({ statusCode: 503 });
    expect(transport.createTransport).not.toHaveBeenCalled();
    vi.stubEnv("SMTP_PASSWORD", "test-smtp-secret"); vi.stubEnv("SMTP_SECURE", "false");
    await expect(assertActivationEmailConfigured()).rejects.toMatchObject({ statusCode: 503 });
  });
  it("sanitizes delivery exceptions and rejected recipients", async () => {
    transport.sendMail.mockRejectedValueOnce(new Error("test-smtp-secret token=test-token"));
    await expect(sendActivationEmail(invitation)).rejects.toMatchObject({ statusCode: 503 });
    try { await sendActivationEmail({ ...invitation, email: "rejected@example.test" }); } catch (error) {
      expect(String(error)).not.toContain("test-smtp-secret");
      expect(error).not.toHaveProperty("cause");
    }
    transport.sendMail.mockResolvedValueOnce({ accepted: [], rejected: [invitation.email] });
    await expect(sendActivationEmail(invitation)).rejects.toMatchObject({ statusCode: 503 });
  });
  it("loads SMTP secrets without importing AWS configuration for local sending", async () => {
    vi.stubEnv("SMTP_CONFIG_SECRET_ID", "smtp-secret-id");
    transport.getSecretString.mockResolvedValue(JSON.stringify({ SMTP_HOST: "smtp.secret.example", SMTP_PORT: 465,
      SMTP_USER: "secret-user", SMTP_PASSWORD: "test-secret", MAIL_FROM: "travel@example.test" }));
    await sendActivationEmail(invitation);
    expect(transport.getSecretString).toHaveBeenCalledWith("smtp-secret-id");
    expect(transport.createTransport).toHaveBeenCalledWith(expect.objectContaining({ host: "smtp.secret.example" }));
  });
});
