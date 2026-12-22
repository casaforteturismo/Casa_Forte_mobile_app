import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  configure: vi.fn(),
  fetchAuthSession: vi.fn(),
  signIn: vi.fn(),
  confirmSignIn: vi.fn(),
  signOut: vi.fn(),
  getCurrentUser: vi.fn(),
  secureStore: {
    deleteItemAsync: vi.fn(),
    getItemAsync: vi.fn(),
    setItemAsync: vi.fn()
  },
  fetch: vi.fn()
}));

vi.mock("aws-amplify", () => ({
  Amplify: {
    configure: mocks.configure
  }
}));

vi.mock("aws-amplify/auth", () => ({
  fetchAuthSession: mocks.fetchAuthSession,
  signIn: mocks.signIn,
  confirmSignIn: mocks.confirmSignIn,
  signOut: mocks.signOut,
  getCurrentUser: mocks.getCurrentUser
}));

vi.mock("expo-secure-store", () => mocks.secureStore);

vi.mock("@config/env", () => ({
  env: {
    authProvider: "cognito",
    awsRegion: "us-east-1",
    cognitoUserPoolId: "us-east-1_testpool",
    cognitoUserPoolClientId: "test-client",
    apiBaseUrl: "https://api.test",
    supportWhatsAppPhone: ""
  }
}));

const { env } = await import("@config/env");
const { authService } = await import("./authService");

describe("authService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    env.authProvider = "cognito";
    mocks.secureStore.getItemAsync.mockResolvedValue(null);
    mocks.signOut.mockResolvedValue(undefined);
    mocks.fetchAuthSession.mockResolvedValue({
      tokens: {
        accessToken: { payload: { "cognito:groups": ["CLIENT"] }, toString: () => "access-token" },
        idToken: { toString: () => "id-token" }
      }
    });
    vi.stubGlobal("fetch", mocks.fetch);
  });

  it("signs in using username and password", async () => {
    mocks.signIn.mockResolvedValue({ isSignedIn: true });

    await expect(
      authService.signIn({ username: "ana@example.com", password: "Secret123!" })
    ).resolves.toEqual({ isSignedIn: true });

    expect(mocks.signIn).toHaveBeenCalledWith({
      username: "ana@example.com",
      password: "Secret123!",
      options: {
        authFlowType: "USER_PASSWORD_AUTH"
      }
    });
  });

  it("sends the first-access password to the activation API without creating a session", async () => {
    const input = {
      email: "ana@example.test",
      temporaryPassword: "a".repeat(32),
      password: "NewPassword#2026"
    };
    mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ data: { activated: true } }) });
    await expect(authService.completeFirstAccess(input)).resolves.toBeUndefined();
    expect(mocks.fetch).toHaveBeenCalledWith("https://api.test/auth/activate", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input)
    });
    expect(mocks.secureStore.setItemAsync).not.toHaveBeenCalled();
    expect(mocks.signIn).not.toHaveBeenCalled();
  });

  it("returns access and id tokens from the current session", async () => {
    mocks.fetchAuthSession.mockResolvedValue({
      tokens: {
        accessToken: { payload: { "cognito:groups": ["CLIENT"] }, toString: () => "access-token" },
        idToken: { toString: () => "id-token" }
      }
    });

    await expect(authService.getAccessToken()).resolves.toBe("access-token");
    await expect(authService.getIdToken()).resolves.toBe("id-token");
  });

  it("returns null when a session token is not available", async () => {
    mocks.fetchAuthSession.mockResolvedValue({ tokens: undefined });

    await expect(authService.getAccessToken()).resolves.toBeNull();
    await expect(authService.getIdToken()).resolves.toBeNull();
  });

  it("uses Cognito for sign-in instead of local demo credential matching", async () => {
    mocks.signIn.mockResolvedValue({ isSignedIn: true, nextStep: { signInStep: "DONE" } });

    await authService.signIn({
      username: "ana@example.com",
      password: "Secret123!"
    });

    expect(mocks.signIn).toHaveBeenCalledWith({
      username: "ana@example.com",
      password: "Secret123!",
      options: { authFlowType: "USER_PASSWORD_AUTH" }
    });
  });

  it("signs in against the shared local server and stores the returned session", async () => {
    env.authProvider = "local";
    mocks.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          accessToken: "local-access-token",
          idToken: "local-id-token",
          expiresAt: 1783987199000,
          user: {
            clientId: "client-local-1",
            email: "cliente.novo@example.com",
            username: "Cliente Novo",
            role: "CLIENT"
          }
        }
      })
    });

    await expect(
      authService.signIn({
        username: "cliente.novo@example.com",
        password: "LocalPass123!"
      })
    ).resolves.toEqual({
      isSignedIn: true,
      nextStep: {
        signInStep: "DONE"
      }
    });

    expect(mocks.fetch).toHaveBeenCalledWith("https://api.test/auth/login", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        email: "cliente.novo@example.com",
        password: "LocalPass123!"
      })
    });

    expect(mocks.signIn).not.toHaveBeenCalled();
    expect(mocks.secureStore.setItemAsync).toHaveBeenCalledWith(
      "casa_forte_local_session_v1",
      JSON.stringify({
        accessToken: "local-access-token",
        idToken: "local-id-token",
        expiresAt: 1783987199000,
        user: {
          username: "Cliente Novo",
          userId: "client-local-1",
          role: "CLIENT"
        }
      })
    );
  });

  it("returns the role from a local session", async () => {
    env.authProvider = "local";
    mocks.secureStore.getItemAsync.mockResolvedValue(
      JSON.stringify({
        accessToken: "client-token",
        expiresAt: Date.now() + 60_000,
        user: { username: "Cliente", userId: "client-001", role: "CLIENT" }
      })
    );

    await expect(authService.getCurrentUser()).resolves.toEqual({
      username: "Cliente",
      userId: "client-001",
      role: "CLIENT"
    });
  });

  it("allows Cognito sessions for client-only accounts", async () => {
    mocks.fetchAuthSession.mockResolvedValue({
      tokens: { accessToken: { payload: { "cognito:groups": ["CLIENT"] } } }
    });
    mocks.getCurrentUser.mockResolvedValue({ username: "cliente@example.com" });

    await expect(authService.getCurrentUser()).resolves.toEqual({
      username: "cliente@example.com",
      role: "CLIENT"
    });
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it.each([
    ["ADMIN"], ["SELLER"], ["CLIENT", "ADMIN"], ["CLIENT", "SELLER"], ["UNKNOWN"], []
  ])("rejects restored Cognito sessions with non-client groups %j", async (...groups) => {
      mocks.fetchAuthSession.mockResolvedValue({
        tokens: { accessToken: { payload: { "cognito:groups": groups } } }
      });
      await expect(authService.getCurrentUser()).rejects.toThrow("exclusivo para clientes");
      expect(mocks.signOut).toHaveBeenCalledOnce();
      expect(mocks.getCurrentUser).not.toHaveBeenCalled();
    });

  it("clears Cognito sessions without a supported app role", async () => {
    mocks.fetchAuthSession.mockResolvedValue({
      tokens: { accessToken: { payload: { "cognito:groups": [] } } }
    });

    await expect(authService.getCurrentUser()).rejects.toThrow(
      "exclusivo para clientes"
    );
    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(mocks.getCurrentUser).not.toHaveBeenCalled();
  });

  it("revokes a local session before clearing it from secure storage", async () => {
    env.authProvider = "local";
    mocks.secureStore.getItemAsync.mockResolvedValue(
      JSON.stringify({
        accessToken: "local-access-token",
        expiresAt: Date.now() + 60_000,
        user: { username: "Cliente", userId: "client-001" }
      })
    );
    mocks.fetch.mockResolvedValue({ ok: true });

    await authService.signOut();

    expect(mocks.fetch).toHaveBeenCalledWith("https://api.test/auth/logout", {
      method: "POST",
      headers: { authorization: "Bearer local-access-token" }
    });
    expect(mocks.secureStore.deleteItemAsync).toHaveBeenCalledWith("casa_forte_local_session_v1");
  });

  it("does not bypass Cognito for the old local demo account", async () => {
    mocks.signIn.mockResolvedValue({ isSignedIn: true });

    await expect(
      authService.signIn({ username: "legacy-demo@example.com", password: "NotLocalDemo123!" })
    ).resolves.toEqual({ isSignedIn: true });

    expect(mocks.signIn).toHaveBeenCalledWith({
      username: "legacy-demo@example.com",
      password: "NotLocalDemo123!",
      options: {
        authFlowType: "USER_PASSWORD_AUTH"
      }
    });
  });

  it("returns a TOTP challenge to the authentication provider", async () => {
    const challenge = {
      isSignedIn: false,
      nextStep: { signInStep: "CONFIRM_SIGN_IN_WITH_TOTP_CODE" }
    };
    mocks.signIn.mockResolvedValue(challenge);

    await expect(
      authService.signIn({ username: "ana@example.com", password: "Secret123!" })
    ).resolves.toEqual(challenge);
  });

  it("confirms a six-digit TOTP code", async () => {
    mocks.confirmSignIn.mockResolvedValue({ isSignedIn: true, nextStep: { signInStep: "DONE" } });

    await authService.confirmMfaCode("123 456");

    expect(mocks.confirmSignIn).toHaveBeenCalledWith({ challengeResponse: "123456" });
  });

  it("rejects invalid TOTP input before contacting Cognito", async () => {
    await expect(authService.confirmMfaCode("123")).rejects.toThrow(
      "Informe o código de seis dígitos do aplicativo autenticador."
    );
    expect(mocks.confirmSignIn).not.toHaveBeenCalled();
  });

  it.each(["ADMIN", "SELLER", "UNKNOWN", undefined])("rejects local sign-in for role %s without storing its token", async (role) => {
    env.authProvider = "local";
    mocks.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { accessToken: "blocked-token", user: { userId: "internal-1", username: "Interno", role } } })
    });
    mocks.fetch.mockResolvedValueOnce({ ok: true });
    await expect(authService.signIn({ username: "internal@example.test", password: "Password#2026" })).rejects.toThrow("painel web");
    expect(mocks.secureStore.setItemAsync).not.toHaveBeenCalled();
    expect(mocks.fetch).toHaveBeenLastCalledWith("https://api.test/auth/logout", {
      method: "POST", headers: { authorization: "Bearer blocked-token" }
    });
    expect(mocks.secureStore.deleteItemAsync).toHaveBeenCalledWith("casa_forte_local_session_v1");
  });

  it.each(["ADMIN", "SELLER", "UNKNOWN", undefined])("clears an old local session with role %s on restore", async (role) => {
    env.authProvider = "local";
    mocks.secureStore.getItemAsync.mockResolvedValue(JSON.stringify({
      accessToken: "old-token", expiresAt: Date.now() + 60_000,
      user: { userId: "old-user", username: "Interno", role }
    }));
    mocks.fetch.mockRejectedValueOnce(new Error("Offline"));
    await expect(authService.getCurrentUser()).rejects.toThrow("exclusivo para clientes");
    expect(mocks.secureStore.deleteItemAsync).toHaveBeenCalledWith("casa_forte_local_session_v1");
  });

  it.each(["getAccessToken", "getIdToken"] as const)("does not expose an old local administrator session through %s", async (method) => {
    env.authProvider = "local";
    mocks.secureStore.getItemAsync.mockResolvedValue(JSON.stringify({
      accessToken: "admin-token", idToken: "admin-id", expiresAt: Date.now() + 60_000,
      user: { userId: "admin", username: "Interno", role: "ADMIN" }
    }));
    mocks.fetch.mockResolvedValueOnce({ ok: true });
    await expect(authService[method]()).rejects.toThrow("painel web");
    expect(mocks.secureStore.deleteItemAsync).toHaveBeenCalledOnce();
  });

  it.each(["getAccessToken", "getIdToken"] as const)("rejects Cognito administrative tokens through %s", async (method) => {
    mocks.fetchAuthSession.mockResolvedValue({
      tokens: { accessToken: { payload: { "cognito:groups": ["CLIENT", "ADMIN"] }, toString: () => "admin-token" }, idToken: { toString: () => "admin-id" } }
    });
    await expect(authService[method]()).rejects.toThrow("exclusivo para clientes");
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it("rejects a non-client Cognito account immediately after sign-in", async () => {
    mocks.signIn.mockResolvedValueOnce({ isSignedIn: true, nextStep: { signInStep: "DONE" } });
    mocks.fetchAuthSession.mockResolvedValueOnce({ tokens: { accessToken: { payload: { "cognito:groups": ["SELLER"] } } } });
    await expect(authService.signIn({ username: "seller@example.test", password: "Password#2026" })).rejects.toThrow("painel web");
    expect(mocks.signOut).toHaveBeenCalledTimes(2);
  });

  it("rejects a non-client account after successful MFA", async () => {
    mocks.confirmSignIn.mockResolvedValueOnce({ isSignedIn: true, nextStep: { signInStep: "DONE" } });
    mocks.fetchAuthSession.mockResolvedValueOnce({ tokens: { accessToken: { payload: { "cognito:groups": ["ADMIN"] } } } });
    await expect(authService.confirmMfaCode("123456")).rejects.toMatchObject({ name: "ClientOnlyAccessError" });
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });
});
