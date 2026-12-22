import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { clientActivationContract, type ActivateClientInput, type FirstAccessInput, type InviteClientInput } from "../contracts/clientActivation.js";
import { HttpError } from "../shared/http.js";
import { parseClientProfile } from "./clientProfile.js";

const invitation = clientActivationContract.InviteClientInput.properties;
const activation = clientActivationContract.ActivateClientInput.properties;
const firstAccess = clientActivationContract.FirstAccessInput.properties;

const invitationSchema = z.object({
  name: z.string().trim().min(invitation.name.minLength).max(invitation.name.maxLength),
  email: z.string().trim().email().max(invitation.email.maxLength).transform((value) => value.toLowerCase()),
  profile: z.unknown().optional(),
  role: z.literal("CLIENT")
}).strict();

const activationSchema = z.object({
  token: z.string().min(activation.token.minLength).max(activation.token.maxLength)
    .regex(new RegExp(activation.token.pattern)),
  password: z.string().min(activation.password.minLength).max(activation.password.maxLength)
    .regex(new RegExp(activation.password.pattern))
}).strict();

const firstAccessSchema = z.strictObject({
  email: z.string().trim().email().max(firstAccess.email.maxLength).transform((value) => value.toLowerCase()),
  temporaryPassword: z.string().trim().min(firstAccess.temporaryPassword.minLength).max(firstAccess.temporaryPassword.maxLength)
    .regex(new RegExp(firstAccess.temporaryPassword.pattern)),
  password: activationSchema.shape.password
});

export const activationTtlMs = 24 * 60 * 60 * 1000;
export const invalidActivationMessage = "Link de ativacao invalido, expirado ou ja utilizado. Solicite um novo convite a Casa Forte.";
export const invalidFirstAccess = "E-mail ou senha temporária inválidos. Se o convite expirou ou já foi usado, solicite um novo.";

export const parseClientInvitation = (input: unknown): InviteClientInput => {
  const result = invitationSchema.safeParse(input);
  if (!result.success) throw new HttpError(400, "Informe nome e e-mail validos. A senha deve ser definida pelo proprio cliente.");
  const { profile, ...invitation } = result.data;
  return profile === undefined ? invitation : { ...invitation, profile: parseClientProfile(profile) };
};

export const clientActivationKey = (userId: string) => ({ PK: `USER#${userId}`, SK: "CLIENT_ACTIVATION" });

export const parseClientActivation = (input: unknown): ActivateClientInput | FirstAccessInput => {
  const byPassword = typeof input === "object" && input !== null && "temporaryPassword" in input;
  const result = byPassword ? firstAccessSchema.safeParse(input) : activationSchema.safeParse(input);
  if (!result.success) {
    const passwordIssue = result.error.issues.some((issue) => issue.path[0] === "password");
    throw new HttpError(400, passwordIssue
      ? "A senha deve ter entre 12 e 128 caracteres, maiuscula, minuscula, numero e simbolo, sem espacos."
      : byPassword ? invalidFirstAccess : invalidActivationMessage);
  }
  const temporaryPassword = "temporaryPassword" in result.data ? result.data.temporaryPassword : result.data.token.split(".").at(-1);
  if (result.data.password === temporaryPassword) throw new HttpError(400, "Escolha uma senha diferente da senha temporária.");
  return result.data;
};

export const hashActivationToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const createActivationToken = () => {
  const token = randomBytes(24).toString("base64url");
  return { token, tokenHash: hashActivationToken(token), expiresAt: Date.now() + activationTtlMs };
};

export const activationUrl = (token: string) => {
  const raw = process.env.CLIENT_ACTIVATION_BASE_URL?.trim();
  try {
    if (!raw) throw new Error();
    const url = new URL(raw);
    const isDevelopmentLoopback = process.env.NODE_ENV !== "production" &&
      url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
    if ((url.protocol !== "https:" && !isDevelopmentLoopback) || url.username || url.password ||
      (raw !== url.origin && raw !== `${url.origin}/`)) throw new Error();
    return `${url.origin}/activate-account#token=${encodeURIComponent(token)}`;
  } catch {
    throw new HttpError(503, "Configure a URL publica HTTPS do portal para enviar os convites de acesso.");
  }
};
