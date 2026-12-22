import { afterEach, describe, expect, it, vi } from "vitest";
import { activationTtlMs, activationUrl, createActivationToken, hashActivationToken, parseClientActivation, parseClientInvitation } from "../src/domain/clientActivation.js";

describe("client activation contract", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("normalizes invited client data and refuses administrator-provided passwords", () => {
    expect(parseClientInvitation({ name: " Cliente ", email: "CLIENT@EXAMPLE.TEST ", role: "CLIENT" })).toEqual({ name: "Cliente", email: "client@example.test", role: "CLIENT" });
    expect(() => parseClientInvitation({ name: "Cliente", email: "client@example.test", role: "CLIENT", password: "Password#2026" })).toThrow();
    expect(() => parseClientInvitation({ name: "Cliente", email: "invalid", role: "CLIENT" })).toThrow();
  });
  it("enforces password length and composition from the canonical contract", () => {
    const token = createActivationToken().token;
    expect(parseClientActivation({ token, password: "CustomerPassword#2026" }).password).toBe("CustomerPassword#2026");
    for (const password of ["weak", "MissingNumbers!", "Aa1!" + "x".repeat(125), "Customer Password#2026", "Customer\tPassword#2026"]) {
      expect(() => parseClientActivation({ token, password })).toThrow();
    }
  });
  it("generates high entropy one-day invitations with only a hash for persistence", () => {
    const before = Date.now();
    const first = createActivationToken();
    expect(first.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(first.tokenHash).toBe(hashActivationToken(first.token));
    expect(first.expiresAt).toBeGreaterThanOrEqual(before + activationTtlMs);
    expect(createActivationToken().token).not.toBe(first.token);
  });
  it("uses a configured HTTPS origin and keeps the token out of URL queries", () => {
    vi.stubEnv("CLIENT_ACTIVATION_BASE_URL", "https://portal.example.test/");
    expect(activationUrl("opaque-token")).toBe("https://portal.example.test/activate-account#token=opaque-token");
    for (const origin of ["http://outside.example.test", "https://user:secret@portal.example.test", "https://portal.example.test/path", "https://portal.example.test?query=1"]) {
      vi.stubEnv("CLIENT_ACTIVATION_BASE_URL", origin);
      expect(() => activationUrl("opaque-token")).toThrow();
    }
    vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("CLIENT_ACTIVATION_BASE_URL", "http://127.0.0.1:3333");
    expect(() => activationUrl("opaque-token")).toThrow();
  });
});
