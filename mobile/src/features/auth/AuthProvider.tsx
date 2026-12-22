import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { authService, ClientOnlyAccessError, getSignInStepMessage, type MobileAuthRole } from "@services/auth/authService";
import { offlineTravel } from "@features/trips/offlineTravel";
import { env } from "@config/env";

export type MfaChallenge = {
  type: "totp";
  setupUri?: string;
  sharedSecret?: string;
};

export type AuthRole = MobileAuthRole;

type AuthContextValue = {
  isLoading: boolean;
  isAuthenticated: boolean;
  role?: AuthRole;
  username?: string;
  userId?: string;
  mfaChallenge: MfaChallenge | null;
  signIn: (username: string, password: string) => Promise<void>;
  confirmMfaCode: (code: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  return env.demoMode ? <DemoAuthProvider>{children}</DemoAuthProvider> : <LiveAuthProvider>{children}</LiveAuthProvider>;
};

const DemoAuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [signedIn, setSignedIn] = useState(true);
  const value: AuthContextValue = {
    isLoading: false,
    isAuthenticated: signedIn,
    role: "CLIENT",
    username: "Marina · Teste",
    userId: "demo-client",
    mfaChallenge: null,
    async signIn() { setSignedIn(true); },
    async confirmMfaCode() {},
    async signOut() {
      await offlineTravel.clear("demo-client").catch(() => {});
      setSignedIn(false);
    }
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

const LiveAuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [isLoading, setIsLoading] = useState(true);
  const [username, setUsername] = useState<string | undefined>();
  const [userId, setUserId] = useState<string | undefined>();
  const [role, setRole] = useState<AuthRole | undefined>();
  const [mfaChallenge, setMfaChallenge] = useState<MfaChallenge | null>(null);
  const clearBlockedChallenge = (error: unknown): never => {
    if (error instanceof ClientOnlyAccessError) setMfaChallenge(null);
    throw error;
  };

  useEffect(() => {
    authService
      .getCurrentUser()
      .then((user) => {
        setUsername(user.username);
        setUserId(user.userId);
        setRole(user.role);
      })
      .catch(() => {
        setUsername(undefined);
        setUserId(undefined);
        setRole(undefined);
      })
      .finally(() => setIsLoading(false));
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      isLoading,
      isAuthenticated: Boolean(username),
      role,
      username,
      userId,
      mfaChallenge,
      async signIn(login, password) {
        const output = await authService.signIn({ username: login, password }).catch(clearBlockedChallenge);

        if (output.isSignedIn) {
          const user = await authService.getCurrentUser();
          setMfaChallenge(null);
          setUsername(user.username);
          setUserId(user.userId);
          setRole(user.role);
          return;
        }

        const step = output.nextStep;
        if (step.signInStep === "CONFIRM_SIGN_IN_WITH_TOTP_CODE") {
          setMfaChallenge({ type: "totp" });
          return;
        }

        if (step.signInStep === "CONTINUE_SIGN_IN_WITH_TOTP_SETUP") {
          setMfaChallenge({
            type: "totp",
            setupUri: step.totpSetupDetails.getSetupUri("Casa Forte Turismo").toString(),
            sharedSecret: step.totpSetupDetails.sharedSecret
          });
          return;
        }

        await authService.signOut();
        throw new Error(getSignInStepMessage(step.signInStep));
      },
      async confirmMfaCode(code) {
        const output = await authService.confirmMfaCode(code).catch(clearBlockedChallenge);

        if (!output.isSignedIn) {
          const step = output.nextStep;
          if (step.signInStep === "CONFIRM_SIGN_IN_WITH_TOTP_CODE") {
            setMfaChallenge({ type: "totp" });
            return;
          }
          if (step.signInStep === "CONTINUE_SIGN_IN_WITH_TOTP_SETUP") {
            setMfaChallenge({
              type: "totp",
              setupUri: step.totpSetupDetails.getSetupUri("Casa Forte Turismo").toString(),
              sharedSecret: step.totpSetupDetails.sharedSecret
            });
            return;
          }
          throw new Error(getSignInStepMessage(step.signInStep));
        }

        const user = await authService.getCurrentUser();
        setMfaChallenge(null);
        setUsername(user.username);
        setUserId(user.userId);
        setRole(user.role);
      },
      async signOut() {
        setIsLoading(true);
        try {
          if (userId) await offlineTravel.clear(userId).catch(() => {});
          await authService.signOut();
        } finally {
          setMfaChallenge(null); setUsername(undefined); setUserId(undefined); setRole(undefined); setIsLoading(false);
        }
      }
    }),
    [isLoading, mfaChallenge, role, username, userId]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
};
