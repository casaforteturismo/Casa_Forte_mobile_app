import { Amplify } from "aws-amplify";
import { confirmSignIn, fetchAuthSession, signIn, signOut, getCurrentUser } from "aws-amplify/auth";
import * as SecureStore from "expo-secure-store";
import { env } from "@config/env";
import type { ActivateClientResult, FirstAccessInput } from "@features/admin/generated/clientActivation";

const localSessionKey = "casa_forte_local_session_v1";

type LocalSession = {
  accessToken: string;
  idToken?: string;
  expiresAt: number;
  user: {
    username: string;
    userId: string;
    role?: "CLIENT" | "SELLER" | "ADMIN";
  };
};

type LocalLoginResponse = {
  success?: boolean;
  data?: {
    accessToken?: string;
    idToken?: string;
    expiresAt?: number;
    user?: {
      clientId?: string;
      email?: string;
      username?: string;
      userId?: string;
      role?: "CLIENT" | "SELLER" | "ADMIN";
    };
  };
  error?: {
    message?: string;
  };
};

export type MobileAuthRole = "CLIENT";

export class ClientOnlyAccessError extends Error {
  constructor() {
    super("O aplicativo é exclusivo para clientes. Administradores e vendedores devem usar o painel web.");
    this.name = "ClientOnlyAccessError";
  }
}

const getRoleFromGroups = (groups: unknown): MobileAuthRole | undefined => {
  const groupNames = Array.isArray(groups)
    ? groups.filter((group): group is string => typeof group === "string")
    : typeof groups === "string"
      ? [groups]
      : [];

  // Internal groups take precedence on the API, so mixed-role accounts must
  // also use the web portal instead of receiving an administrative API scope.
  if (groupNames.includes("ADMIN") || groupNames.includes("SELLER")) return undefined;
  if (groupNames.includes("CLIENT")) return "CLIENT";
  return undefined;
};

const isPlaceholder = (value: string) =>
  !value.trim() || value.includes("xxxxxxxx") || value.includes("example.com");

const assertAuthConfigured = () => {
  if (isPlaceholder(env.cognitoUserPoolId) || isPlaceholder(env.cognitoUserPoolClientId)) {
    throw new Error(
      "Configure EXPO_PUBLIC_COGNITO_USER_POOL_ID e EXPO_PUBLIC_COGNITO_USER_POOL_CLIENT_ID com os outputs do deploy."
    );
  }
};

const isLocalAuthEnabled = () => env.authProvider === "local";

const getStoredLocalSession = async () => {
  const raw = await SecureStore.getItemAsync(localSessionKey);

  if (!raw) {
    return null;
  }

  try {
    const session = JSON.parse(raw) as LocalSession;

    if (!session.accessToken || !Number.isFinite(session.expiresAt) || session.expiresAt <= Date.now() || !session.user?.userId) {
      await SecureStore.deleteItemAsync(localSessionKey);
      return null;
    }

    return session;
  } catch {
    await SecureStore.deleteItemAsync(localSessionKey);
    return null;
  }
};

const clearLocalSession = async (accessToken?: string) => {
  if (accessToken) {
    try {
      await fetch(`${env.apiBaseUrl.replace(/\/+$/, "")}/auth/logout`, {
        method: "POST", headers: { authorization: `Bearer ${accessToken}` }
      });
    } catch { /* Remove the device session even when the API cannot be reached. */ }
  }
  await SecureStore.deleteItemAsync(localSessionKey);
};

const getClientLocalSession = async () => {
  const session = await getStoredLocalSession();
  if (session && session.user.role !== "CLIENT") {
    await clearLocalSession(session.accessToken);
    throw new ClientOnlyAccessError();
  }
  return session;
};

const assertCognitoClientRole = async (session: Awaited<ReturnType<typeof fetchAuthSession>>) => {
  if (getRoleFromGroups(session.tokens?.accessToken?.payload["cognito:groups"]) !== "CLIENT") {
    await signOut().catch(() => {});
    throw new ClientOnlyAccessError();
  }
};

const signInLocal = async (input: SignInInput) => {
  const response = await fetch(`${env.apiBaseUrl.replace(/\/+$/, "")}/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify({
      email: input.username.trim(),
      password: input.password
    })
  });
  const body = (await response.json().catch(() => ({}))) as LocalLoginResponse;
  const user = body.data?.user;
  const accessToken = body.data?.accessToken;

  if (!response.ok || !user || !accessToken) {
    throw new Error(body.error?.message ?? "Nao foi possivel entrar no servidor local.");
  }

  if (user.role !== "CLIENT") {
    await clearLocalSession(accessToken);
    throw new ClientOnlyAccessError();
  }

  const session: LocalSession = {
    accessToken,
    idToken: body.data?.idToken ?? accessToken,
    expiresAt: body.data?.expiresAt ?? Date.now() + 7 * 24 * 60 * 60 * 1000,
    user: {
      username: user.username ?? user.email ?? input.username,
      userId: user.clientId ?? user.userId ?? user.email ?? input.username,
      role: user.role
    }
  };

  await SecureStore.setItemAsync(localSessionKey, JSON.stringify(session));

  return {
    isSignedIn: true as const,
    nextStep: {
      signInStep: "DONE" as const
    }
  };
};

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: env.cognitoUserPoolId,
      userPoolClientId: env.cognitoUserPoolClientId,
      loginWith: {
        email: true,
        username: true
      }
    }
  }
});

export type SignInInput = {
  username: string;
  password: string;
};

const signInStepMessages: Record<string, string> = {
  CONFIRM_SIGN_IN_WITH_EMAIL_CODE:
    "Este acesso precisa de um codigo enviado por e-mail. Fale com a equipe Casa Forte para concluir.",
  CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED:
    "Este acesso precisa definir uma nova senha antes de entrar.",
  CONFIRM_SIGN_IN_WITH_PASSWORD: "Informe a senha para continuar.",
  CONFIRM_SIGN_IN_WITH_SMS_CODE:
    "Este acesso precisa de um codigo enviado por SMS. Fale com a equipe Casa Forte para concluir.",
  CONFIRM_SIGN_IN_WITH_TOTP_CODE:
    "Este acesso precisa do codigo do aplicativo autenticador. Fale com a equipe Casa Forte para concluir.",
  CONFIRM_SIGN_UP:
    "Seu cadastro ainda precisa ser confirmado. Verifique seu e-mail ou fale com a Casa Forte.",
  CONTINUE_SIGN_IN_WITH_EMAIL_SETUP:
    "Este acesso precisa configurar e-mail antes de entrar. Fale com a equipe Casa Forte.",
  CONTINUE_SIGN_IN_WITH_FIRST_FACTOR_SELECTION:
    "Este acesso precisa escolher uma forma de entrada. Fale com a equipe Casa Forte.",
  CONTINUE_SIGN_IN_WITH_MFA_SELECTION:
    "Este acesso precisa escolher uma verificacao de seguranca. Fale com a equipe Casa Forte.",
  CONTINUE_SIGN_IN_WITH_MFA_SETUP_SELECTION:
    "Este acesso precisa configurar verificacao de seguranca. Fale com a equipe Casa Forte.",
  CONTINUE_SIGN_IN_WITH_TOTP_SETUP:
    "Este acesso precisa configurar um aplicativo autenticador. Fale com a equipe Casa Forte.",
  RESET_PASSWORD: "Este acesso precisa redefinir a senha antes de entrar."
};

export const getSignInStepMessage = (step?: string) =>
  step
    ? signInStepMessages[step] ??
      "Nao foi possivel concluir a entrada automaticamente. Fale com a equipe Casa Forte."
    : "Nao foi possivel concluir a entrada agora.";

export const authService = {
  async completeFirstAccess(input: FirstAccessInput) {
    const response = await fetch(`${env.apiBaseUrl.replace(/\/+$/, "")}/auth/activate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input)
    });
    const body = (await response.json().catch(() => ({}))) as {
      data?: ActivateClientResult;
      error?: { message?: string };
    };
    if (!response.ok || body.data?.activated !== true) {
      throw new Error(body.error?.message ?? "Não foi possível concluir o primeiro acesso.");
    }
  },

  async signIn(input: SignInInput) {
    if (isLocalAuthEnabled()) {
      return signInLocal(input);
    }

    assertAuthConfigured();

    try {
      await signOut();
    } catch {
      // Ignore stale or missing sessions before starting a fresh sign-in.
    }

    let output = await signIn({
      username: input.username,
      password: input.password,
      options: {
        authFlowType: "USER_PASSWORD_AUTH"
      }
    });

    if (
      !output.isSignedIn &&
      output.nextStep.signInStep === "CONTINUE_SIGN_IN_WITH_MFA_SELECTION" &&
      output.nextStep.allowedMFATypes?.includes("TOTP")
    ) {
      output = await confirmSignIn({ challengeResponse: "TOTP" });
    }

    if (output.isSignedIn) await assertCognitoClientRole(await fetchAuthSession());
    return output;
  },

  async confirmMfaCode(code: string) {
    const normalizedCode = code.replace(/\s/g, "");

    if (!/^\d{6}$/.test(normalizedCode)) {
      throw new Error("Informe o código de seis dígitos do aplicativo autenticador.");
    }

    const output = await confirmSignIn({ challengeResponse: normalizedCode });
    if (output.isSignedIn) await assertCognitoClientRole(await fetchAuthSession());
    return output;
  },

  async signOut() {
    if (isLocalAuthEnabled()) {
      const session = await getStoredLocalSession();
      await clearLocalSession(session?.accessToken);
      return;
    }

    await signOut();
  },

  async getCurrentUser() {
    if (isLocalAuthEnabled()) {
      const session = await getClientLocalSession();

      if (!session) {
        throw new Error("Sessao local nao encontrada");
      }

      return { ...session.user, role: "CLIENT" as const };
    }

    assertAuthConfigured();

    const session = await fetchAuthSession();
    await assertCognitoClientRole(session);
    return { ...(await getCurrentUser()), role: "CLIENT" as const };
  },

  async getAccessToken() {
    if (isLocalAuthEnabled()) {
      const session = await getClientLocalSession();
      return session?.accessToken ?? null;
    }

    assertAuthConfigured();

    const session = await fetchAuthSession();
    if (session.tokens?.accessToken) await assertCognitoClientRole(session);
    return session.tokens?.accessToken?.toString() ?? null;
  },

  async getIdToken() {
    if (isLocalAuthEnabled()) {
      const session = await getClientLocalSession();
      return session?.idToken ?? session?.accessToken ?? null;
    }

    assertAuthConfigured();

    const session = await fetchAuthSession();
    if (session.tokens?.accessToken || session.tokens?.idToken) await assertCognitoClientRole(session);
    return session.tokens?.idToken?.toString() ?? null;
  }
};
