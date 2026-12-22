import nodemailer from "nodemailer";
import { z } from "zod";
import { HttpError } from "../shared/http.js";

export type ActivationEmail = { email: string; name: string; activationUrl: string; temporaryPassword: string };

const unavailable = () => new HttpError(503, "Nao foi possivel enviar o convite de acesso. Verifique a configuracao do servico de e-mail e tente novamente.");
const smtpSchema = z.object({
  SMTP_HOST: z.string().trim().min(1).max(253).regex(/^[a-zA-Z0-9.:-]+$/),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  SMTP_SECURE: z.preprocess((value) => typeof value === "boolean" ? String(value) : value, z.enum(["true", "false"]).optional()),
  SMTP_USER: z.string().min(1),
  SMTP_PASSWORD: z.string().min(1),
  MAIL_FROM: z.string().trim().email().max(254)
});

const installationLinks = () => {
  const readLink = (value: string | undefined, platform: string) => {
    if (!value?.trim()) return undefined;
    try {
      const url = new URL(value.trim());
      if (url.protocol !== "https:" || url.username || url.password) throw new Error();
      return `${platform}: ${url.href}`;
    } catch {
      throw new HttpError(503, `Configure um link HTTPS válido para o app ${platform}.`);
    }
  };
  return [
    readLink(process.env.CLIENT_IOS_APP_URL, "iPhone e iPad (iOS)"),
    readLink(process.env.CLIENT_ANDROID_APP_URL, "Android")
  ].filter(Boolean);
};

const smtpConfiguration = async () => {
  try {
    let source: Record<string, unknown> = process.env;
    if (process.env.SMTP_CONFIG_SECRET_ID) {
      const { getSecretString } = await import("../integrations/secrets.js");
      const secret: unknown = JSON.parse(await getSecretString(process.env.SMTP_CONFIG_SECRET_ID));
      if (typeof secret !== "object" || secret === null || Array.isArray(secret)) throw new Error();
      source = secret as Record<string, unknown>;
    }
    const config = smtpSchema.parse(source);
    const secure = config.SMTP_SECURE === undefined ? config.SMTP_PORT === 465 : config.SMTP_SECURE === "true";
    if (config.SMTP_PORT === 465 && !secure) throw new Error();
    return { ...config, secure };
  } catch {
    console.error("Activation SMTP configuration invalid");
    throw unavailable();
  }
};

export const assertActivationEmailConfigured = async (): Promise<void> => {
  installationLinks();
  await smtpConfiguration();
};

export const sendActivationEmail = async (input: ActivationEmail): Promise<void> => {
  const links = installationLinks();
  try {
    const config = await smtpConfiguration();
    const transport = nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.secure,
      requireTLS: !config.secure,
      auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD },
      tls: { rejectUnauthorized: true, minVersion: "TLSv1.2" },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 10_000,
      logger: false,
      debug: false,
      disableFileAccess: true,
      disableUrlAccess: true
    });
    try {
      const result = await transport.sendMail({
        from: config.MAIL_FROM,
        to: { address: input.email, name: input.name },
        subject: "Seu primeiro acesso - Casa Forte Turismo",
        text: [
          `Olá, ${input.name}!`,
          ...(links.length ? [`Instale o app Casa Forte Travel:\n${links.join("\n")}`] : []),
          `E-mail: ${input.email}\nSenha temporária: ${input.temporaryPassword}`,
          "Se já tem o app, toque em Primeiro acesso. Informe os dados acima e escolha a sua nova senha.",
          `Você também pode definir sua senha pelo navegador:\n${input.activationUrl}`,
          "O convite vale por 24 horas e só pode ser usado uma vez.",
          "Se você não esperava este convite, ignore esta mensagem.",
          "Casa Forte Turismo"
        ].join("\n\n")
      });
      if (result.rejected?.length || !result.accepted?.some((value) =>
        value.toLowerCase() === input.email.toLowerCase()
      )) throw new Error();
    } finally {
      transport.close();
    }
  } catch (error) {
    const smtpError = typeof error === "object" && error !== null ? error as {
      name?: unknown; code?: unknown; responseCode?: unknown; command?: unknown;
    } : {};
    console.error("Activation email delivery failed", {
      name: typeof smtpError.name === "string" ? smtpError.name : "Error",
      code: typeof smtpError.code === "string" ? smtpError.code : undefined,
      responseCode: typeof smtpError.responseCode === "number" ? smtpError.responseCode : undefined,
      command: typeof smtpError.command === "string" ? smtpError.command : undefined,
    });
    throw unavailable();
  }
};
