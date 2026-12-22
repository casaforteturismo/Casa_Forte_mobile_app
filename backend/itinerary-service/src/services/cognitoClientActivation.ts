import { randomUUID } from "node:crypto";
import {
  AdminAddUserToGroupCommand,
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminGetUserCommand,
  AdminListGroupsForUserCommand,
  AdminSetUserPasswordCommand,
  AdminUpdateUserAttributesCommand,
  paginateListUsers
} from "@aws-sdk/client-cognito-identity-provider";
import { DeleteCommand, GetCommand, PutCommand, TransactWriteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { clientProfileItem } from "../data/clientProfiles.js";
import type { FirstAccessInput } from "../contracts/clientActivation.js";
import { cognito } from "../data/cognito.js";
import { dynamo } from "../data/dynamo.js";
import { config } from "../shared/config.js";
import { HttpError } from "../shared/http.js";
import {
  activationUrl,
  clientActivationKey as key,
  createActivationToken,
  hashActivationToken,
  invalidFirstAccess,
  parseClientActivation,
  parseClientInvitation
} from "../domain/clientActivation.js";
import { hasClientProfile } from "../domain/clientProfile.js";
import { assertActivationEmailConfigured, sendActivationEmail } from "./activationEmail.js";

type ActivationRecord = {
  PK: string;
  SK: "CLIENT_ACTIVATION";
  username: string;
  userId: string;
  name: string;
  email: string;
  tokenHash: string;
  expiresAt: number;
  state: "SENDING" | "PENDING" | "PROCESSING" | "FAILED" | "ACTIVATED" | "DELETING";
  processingExpiresAt?: number;
};

const invalidActivation = () => new HttpError(400, "Este link de ativação é inválido, expirou ou já foi utilizado. Solicite um novo convite à Casa Forte.");
const isConditionalFailure = (error: unknown) =>
  error instanceof Error && error.name === "ConditionalCheckFailedException";
const attribute = (attributes: Array<{ Name?: string; Value?: string }> | undefined, name: string) =>
  attributes?.find((entry) => entry.Name === name)?.Value;

const createToken = (userId: string) => {
  const generated = createActivationToken();
  const token = `${userId}.${generated.token}`;
  return { ...generated, token, temporaryPassword: generated.token, tokenHash: hashActivationToken(token) };
};

const readRecord = async (userId: string) => {
  const result = await dynamo.send(new GetCommand({ TableName: config.tableName, Key: key(userId), ConsistentRead: true }));
  return result.Item as ActivationRecord | undefined;
};

const readFirstAccessRecord = async ({ email, temporaryPassword }: FirstAccessInput) => {
  for await (const page of paginateListUsers({ client: cognito, stopOnSameToken: true }, {
    UserPoolId: config.userPoolId,
    Filter: `email = ${JSON.stringify(email)}`
  })) {
    for (const user of page.Users ?? []) {
      if (attribute(user.Attributes, "email")?.toLowerCase() !== email) continue;
      const userId = attribute(user.Attributes, "sub");
      if (!userId) continue;
      const record = await readRecord(userId);
      const tokenHash = hashActivationToken(`${userId}.${temporaryPassword}`);
      if (record?.email === email && record.tokenHash === tokenHash) return { record, tokenHash };
    }
  }
  return undefined;
};

const getPendingUser = async (record: ActivationRecord) => {
  const user = await cognito.send(new AdminGetUserCommand({ UserPoolId: config.userPoolId, Username: record.username }));
  if (!user.Enabled || user.UserStatus !== "FORCE_CHANGE_PASSWORD") {
    throw new HttpError(409, "Este cliente já definiu a senha ou está desativado.");
  }
  const groups = await cognito.send(new AdminListGroupsForUserCommand({ UserPoolId: config.userPoolId, Username: record.username }));
  if (groups.Groups?.length !== 1 || groups.Groups[0].GroupName !== "CLIENT" || groups.NextToken) {
    throw invalidActivation();
  }
  return user;
};

export const inviteCognitoClient = async (input: unknown) => {
  const payload = parseClientInvitation(input);
  await assertActivationEmailConfigured();
  // Validate the trusted portal URL before creating any user or sending mail.
  activationUrl(randomUUID());
  const result = await cognito.send(new AdminCreateUserCommand({
    UserPoolId: config.userPoolId,
    Username: payload.email.toLowerCase(),
    MessageAction: "SUPPRESS",
    UserAttributes: [
      { Name: "email", Value: payload.email.toLowerCase() },
      { Name: "email_verified", Value: "false" },
      { Name: "name", Value: payload.name }
    ]
  }));
  const username = result.User?.Username ?? payload.email.toLowerCase();
  const userId = attribute(result.User?.Attributes, "sub");
  let provisionTokenHash = "";
  try {
    if (!userId) throw new HttpError(500, "Não foi possível preparar o convite do cliente.");
    const generated = createToken(userId);
    provisionTokenHash = generated.tokenHash;
    const record: ActivationRecord = {
      ...key(userId), SK: "CLIENT_ACTIVATION", username, userId,
      name: payload.name, email: payload.email.toLowerCase(), tokenHash: generated.tokenHash,
      expiresAt: generated.expiresAt, state: "SENDING", processingExpiresAt: Date.now() + 120000
    };
    await dynamo.send(new PutCommand({ TableName: config.tableName, Item: record, ConditionExpression: "attribute_not_exists(PK)" }));
    await cognito.send(new AdminAddUserToGroupCommand({ UserPoolId: config.userPoolId, Username: username, GroupName: "CLIENT" }));
    await sendActivationEmail({
      email: record.email, name: record.name, activationUrl: activationUrl(generated.token),
      temporaryPassword: generated.temporaryPassword
    });
    const publishInvitation = {
      TableName: config.tableName, Key: key(userId),
      UpdateExpression: "SET #state = :pending REMOVE processingExpiresAt",
      ConditionExpression: "#state = :sending AND tokenHash = :hash",
      ExpressionAttributeNames: { "#state": "state" },
      ExpressionAttributeValues: { ":pending": "PENDING", ":sending": "SENDING", ":hash": generated.tokenHash }
    };
    if (hasClientProfile(payload.profile)) {
      await dynamo.send(new TransactWriteCommand({
        TransactItems: [
          { Update: publishInvitation },
          { Put: {
            TableName: config.tableName,
            Item: clientProfileItem(userId, { profile: payload.profile, version: 1 }),
            ConditionExpression: "attribute_not_exists(PK)"
          } }
        ]
      }));
    } else {
      await dynamo.send(new UpdateCommand(publishInvitation));
    }
    return {
      user: {
        userId, clientId: userId, username: payload.name, email: record.email,
        role: "CLIENT", mode: "client", active: true, passwordSetupRequired: true,
        createdAt: result.User?.UserCreateDate?.toISOString() ?? new Date().toISOString()
      },
      invitationSent: true
    };
  } catch (error) {
    // Roll back only the account created by this request, never an existing account.
    if (userId) {
      try {
        await dynamo.send(new UpdateCommand({
          TableName: config.tableName, Key: key(userId),
          UpdateExpression: "SET #state = :deleting, #ttl = :ttl",
          ConditionExpression: "attribute_not_exists(PK) OR (#state = :sending AND tokenHash = :hash)",
          ExpressionAttributeNames: { "#state": "state", "#ttl": "ttl" },
          ExpressionAttributeValues: { ":deleting": "DELETING", ":sending": "SENDING", ":hash": provisionTokenHash,
            ":ttl": Math.ceil(Date.now() / 1000) + 86400 }
        }));
      } catch {
        // A lost response may have published the invitation already. Preserve that account.
        throw new HttpError(503, "Não foi possível confirmar o convite. Atualize a lista de clientes e verifique o cadastro antes de tentar novamente.");
      }
    }
    let cleanupFailed = false;
    try {
      await cognito.send(new AdminDeleteUserCommand({ UserPoolId: config.userPoolId, Username: username }));
    } catch { cleanupFailed = true; }
    if (userId && !cleanupFailed) {
      try { await dynamo.send(new DeleteCommand({ TableName: config.tableName, Key: key(userId),
        ConditionExpression: "#state = :deleting", ExpressionAttributeNames: { "#state": "state" },
        ExpressionAttributeValues: { ":deleting": "DELETING" } })); }
      catch { cleanupFailed = true; }
    }
    if (cleanupFailed) throw new HttpError(503, "Não foi possível concluir o convite. Solicite ao administrador que verifique o cadastro antes de tentar novamente.");
    throw error;
  }
};

export const resendCognitoClientActivation = async (userId: string) => {
  if (!/^[a-zA-Z0-9-]{1,128}$/.test(userId)) throw new HttpError(400, "Cliente inválido.");
  const record = await readRecord(userId);
  if (!record) throw new HttpError(409, "Este cliente não tem um convite de ativação pendente.");
  const expiredProcessing = ["PROCESSING", "SENDING"].includes(record.state) && Number(record.processingExpiresAt) <= Date.now();
  if (!["PENDING", "FAILED"].includes(record.state) && !expiredProcessing) {
    throw new HttpError(409, "A ativação deste cliente está em andamento ou já foi concluída. Aguarde alguns minutos ou tente entrar no portal.");
  }
  await getPendingUser(record);
  await assertActivationEmailConfigured();
  const generated = createToken(userId);
  const url = activationUrl(generated.token);
  // Conditional rotation cannot replace a token while activation is processing.
  try {
    await dynamo.send(new UpdateCommand({
      TableName: config.tableName, Key: key(userId),
      UpdateExpression: "SET tokenHash = :next, expiresAt = :expires, #state = :pending REMOVE processingExpiresAt",
      ConditionExpression: "tokenHash = :previous AND (#state = :pending OR #state = :failed OR ((#state = :processing OR #state = :sending) AND processingExpiresAt <= :now))",
      ExpressionAttributeNames: { "#state": "state" },
      ExpressionAttributeValues: { ":next": generated.tokenHash, ":previous": record.tokenHash, ":expires": generated.expiresAt,
        ":pending": "PENDING", ":failed": "FAILED", ":processing": "PROCESSING", ":sending": "SENDING", ":now": Date.now() }
    }));
  } catch (error) {
    if (isConditionalFailure(error)) throw new HttpError(409, "O convite foi alterado. Atualize a lista e tente novamente.");
    throw error;
  }
  try {
    await sendActivationEmail({
      email: record.email, name: record.name, activationUrl: url,
      temporaryPassword: generated.temporaryPassword
    });
  } catch (error) {
    try {
      // Preserve the previous invitation only if nobody claimed or replaced the new one.
      await dynamo.send(new UpdateCommand({
        TableName: config.tableName, Key: key(userId),
        UpdateExpression: "SET tokenHash = :previous, expiresAt = :expires, #state = :previousState",
        ConditionExpression: "tokenHash = :next AND #state = :pending",
        ExpressionAttributeNames: { "#state": "state" },
        ExpressionAttributeValues: { ":previous": record.tokenHash, ":expires": record.expiresAt,
          ":previousState": ["PROCESSING", "SENDING"].includes(record.state) ? "FAILED" : record.state,
          ":next": generated.tokenHash, ":pending": "PENDING" }
      }));
    } catch { /* Never restore a token after another request has claimed it. */ }
    throw error;
  }
  return { sent: true as const };
};

export const enforceActivationRateLimit = async (sourceIp: string) => {
  const window = Math.floor(Date.now() / (15 * 60 * 1000));
  try {
    await dynamo.send(new UpdateCommand({
      TableName: config.tableName,
      Key: { PK: `ACTIVATION_RATE#${hashActivationToken(sourceIp)}`, SK: `WINDOW#${window}` },
      UpdateExpression: "SET #ttl = :ttl ADD attempts :one",
      ConditionExpression: "attribute_not_exists(attempts) OR attempts < :max",
      ExpressionAttributeNames: { "#ttl": "ttl" },
      ExpressionAttributeValues: { ":ttl": (window + 1) * 15 * 60, ":one": 1, ":max": 10 }
    }));
  } catch (error) {
    if (isConditionalFailure(error)) throw new HttpError(429, "Muitas tentativas. Aguarde alguns minutos e tente novamente.");
    throw error;
  }
};

export const activateCognitoClient = async (input: unknown) => {
  const payload = parseClientActivation(input);
  let record: ActivationRecord | undefined;
  let tokenHash: string | undefined;
  const invalid = "temporaryPassword" in payload ? () => new HttpError(400, invalidFirstAccess) : invalidActivation;
  if ("temporaryPassword" in payload) {
    const match = await readFirstAccessRecord(payload);
    record = match?.record;
    tokenHash = match?.tokenHash;
  } else {
    const separator = payload.token.indexOf(".");
    const userId = payload.token.slice(0, separator);
    if (separator < 1 || !/^[a-zA-Z0-9-]{1,128}$/.test(userId)) throw invalid();
    record = await readRecord(userId);
    tokenHash = hashActivationToken(payload.token);
  }
  if (!record || !tokenHash || record.state !== "PENDING" || record.tokenHash !== tokenHash || record.expiresAt <= Date.now()) {
    throw invalid();
  }
  const { userId } = record;
  try { await getPendingUser(record); } catch { throw invalid(); }
  try {
    await dynamo.send(new UpdateCommand({
      TableName: config.tableName, Key: key(userId),
      UpdateExpression: "SET #state = :processing, processingExpiresAt = :lease",
      ConditionExpression: "tokenHash = :hash AND expiresAt > :now AND #state = :pending",
      ExpressionAttributeNames: { "#state": "state" },
      ExpressionAttributeValues: { ":hash": tokenHash, ":now": Date.now(), ":pending": "PENDING", ":processing": "PROCESSING", ":lease": Date.now() + 120000 }
    }));
  } catch (error) {
    if (isConditionalFailure(error)) throw invalid();
    throw error;
  }
  try {
    await cognito.send(new AdminUpdateUserAttributesCommand({ UserPoolId: config.userPoolId, Username: record.username,
      UserAttributes: [{ Name: "email_verified", Value: "true" }] }));
    await cognito.send(new AdminSetUserPasswordCommand({ UserPoolId: config.userPoolId, Username: record.username,
      Password: payload.password, Permanent: true }));
    await dynamo.send(new UpdateCommand({
      TableName: config.tableName, Key: key(userId), UpdateExpression: "SET #state = :activated, #ttl = :ttl REMOVE tokenHash",
      ConditionExpression: "#state = :processing AND tokenHash = :hash", ExpressionAttributeNames: { "#state": "state", "#ttl": "ttl" },
      ExpressionAttributeValues: { ":activated": "ACTIVATED", ":processing": "PROCESSING", ":hash": record.tokenHash,
        ":ttl": Math.ceil(Date.now() / 1000) + 86400 }
    }));
  } catch {
    // Never restore a consumed token after an uncertain provider result.
    try {
      await dynamo.send(new UpdateCommand({
        TableName: config.tableName, Key: key(userId), UpdateExpression: "SET #state = :failed",
        ConditionExpression: "#state = :processing AND tokenHash = :hash", ExpressionAttributeNames: { "#state": "state" },
        ExpressionAttributeValues: { ":failed": "FAILED", ":processing": "PROCESSING", ":hash": record.tokenHash }
      }));
    } catch { /* The token remains unusable if the provider state is uncertain. */ }
    throw new HttpError(503, "Não foi possível concluir a ativação. Tente entrar no portal; se necessário, solicite um novo convite.");
  }
  return { activated: true as const };
};
