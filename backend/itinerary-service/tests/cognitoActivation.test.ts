import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  process.env.TABLE_NAME = "activation-test-table";
  process.env.DOCUMENTS_BUCKET_NAME = "documents";
  process.env.USER_POOL_ID = "us-east-1_testpool";
  process.env.USER_POOL_CLIENT_ID = "test-client";
  return { dynamoSend: vi.fn(), cognitoSend: vi.fn(), sendEmail: vi.fn(), configured: vi.fn() };
});
vi.mock("../src/data/dynamo.js", () => ({ dynamo: { send: mocks.dynamoSend } }));
vi.mock("../src/data/cognito.js", () => ({ cognito: { send: mocks.cognitoSend } }));
vi.mock("../src/services/activationEmail.js", () => ({ sendActivationEmail: mocks.sendEmail, assertActivationEmailConfigured: mocks.configured }));
vi.mock("@aws-sdk/client-cognito-identity-provider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@aws-sdk/client-cognito-identity-provider")>();
  return {
    ...actual,
    paginateListUsers: async function* (_configuration: unknown, input: ConstructorParameters<typeof actual.ListUsersCommand>[0]) {
      yield await mocks.cognitoSend(new actual.ListUsersCommand(input));
    }
  };
});

const { activateCognitoClient, resendCognitoClientActivation, inviteCognitoClient, enforceActivationRateLimit } =
  await import("../src/services/cognitoClientActivation.js");
const { hashActivationToken } = await import("../src/domain/clientActivation.js");
const { HttpError } = await import("../src/shared/http.js");
const userId = "client-001";
const token = `${userId}.${"a".repeat(43)}`;
const password = "ClientChosen#2026";
type Row = Record<string, unknown>;
let row: Row | undefined;
let profileRow: Row | undefined;
let providerStatus: string;
let enabled: boolean;
let groups: string[];
const conditionalFailure = () => Object.assign(new Error("Conditional check failed"), { name: "ConditionalCheckFailedException" });

beforeEach(() => {
  vi.resetAllMocks();
  process.env.CLIENT_ACTIVATION_BASE_URL = "https://portal.example.test";
  providerStatus = "FORCE_CHANGE_PASSWORD";
  enabled = true;
  groups = ["CLIENT"];
  profileRow = undefined;
  row = { PK: `USER#${userId}`, SK: "CLIENT_ACTIVATION", userId, username: "client@example.test",
    name: "Cliente", email: "client@example.test", tokenHash: hashActivationToken(token),
    expiresAt: Date.now() + 86400000, state: "PENDING" };
  mocks.configured.mockResolvedValue(undefined);
  mocks.sendEmail.mockResolvedValue(undefined);
  mocks.cognitoSend.mockImplementation(async (command) => {
    switch (command.constructor.name) {
      case "AdminGetUserCommand": return { Enabled: enabled, UserStatus: providerStatus };
      case "AdminListGroupsForUserCommand": return { Groups: groups.map((GroupName) => ({ GroupName })) };
      case "AdminCreateUserCommand": return { User: { Username: "client@example.test", Attributes: [{ Name: "sub", Value: userId }] } };
      case "ListUsersCommand": return { Users: command.input.Filter === 'email = "client@example.test"'
        ? [{ Attributes: [{ Name: "sub", Value: userId }, { Name: "email", Value: "client@example.test" }] }]
        : [] };
      case "AdminSetUserPasswordCommand": providerStatus = "CONFIRMED"; return {};
      default: return {};
    }
  });
  mocks.dynamoSend.mockImplementation(async (command) => {
    const input = command.input;
    if (command.constructor.name === "GetCommand") return { Item: row && structuredClone(row) };
    if (command.constructor.name === "PutCommand") { row = structuredClone(input.Item); return {}; }
    if (command.constructor.name === "DeleteCommand") { row = undefined; return {}; }
    if (command.constructor.name === "TransactWriteCommand") {
      const [publish, profile] = input.TransactItems;
      if (!row || row.state !== "SENDING" ||
          row.tokenHash !== publish.Update.ExpressionAttributeValues[":hash"] || profileRow) {
        throw conditionalFailure();
      }
      row.state = "PENDING";
      delete row.processingExpiresAt;
      profileRow = structuredClone(profile.Put.Item);
      return {};
    }
    if (input.Key.PK.startsWith("ACTIVATION_RATE#")) return {};
    const values = input.ExpressionAttributeValues;
    if (input.UpdateExpression.includes(":processing") && input.UpdateExpression.startsWith("SET #state = :processing")) {
      if (!row || row.state !== "PENDING" || row.tokenHash !== values[":hash"] || Number(row.expiresAt) <= values[":now"]) throw conditionalFailure();
      row.state = "PROCESSING";
      row.processingExpiresAt = values[":lease"];
    } else if (input.UpdateExpression.includes(":activated")) {
      if (!row || row.state !== "PROCESSING" || row.tokenHash !== values[":hash"]) throw conditionalFailure();
      row.state = "ACTIVATED";
      delete row.tokenHash;
    } else if (input.UpdateExpression.startsWith("SET #state = :failed")) {
      if (!row || row.state !== "PROCESSING" || row.tokenHash !== values[":hash"]) throw conditionalFailure();
      row.state = "FAILED";
    } else if (input.UpdateExpression.startsWith("SET #state = :deleting")) {
      if (row && (row.state !== "SENDING" || row.tokenHash !== values[":hash"])) throw conditionalFailure();
      if (!row) row = { ...input.Key };
      row.state = "DELETING";
    } else if (input.UpdateExpression.startsWith("SET #state = :pending")) {
      if (!row || row.state !== "SENDING" || row.tokenHash !== values[":hash"]) throw conditionalFailure();
      row.state = "PENDING";
      delete row.processingExpiresAt;
    } else if (input.UpdateExpression.startsWith("SET tokenHash = :next")) {
      const stale = ["PROCESSING", "SENDING"].includes(String(row?.state)) && Number(row?.processingExpiresAt) <= values[":now"];
      if (!row || row.tokenHash !== values[":previous"] || (!["PENDING", "FAILED"].includes(String(row.state)) && !stale)) throw conditionalFailure();
      Object.assign(row, { tokenHash: values[":next"], expiresAt: values[":expires"], state: "PENDING" });
      delete row.processingExpiresAt;
    } else if (input.UpdateExpression.startsWith("SET tokenHash = :previous")) {
      if (!row || row.tokenHash !== values[":next"] || row.state !== "PENDING") throw conditionalFailure();
      Object.assign(row, { tokenHash: values[":previous"], expiresAt: values[":expires"], state: values[":previousState"] });
    } else throw new Error("Unexpected DynamoDB operation in test");
    return {};
  });
});

describe("Cognito client activation", () => {
  it("does not allow resending or activation while the initial email is in progress", async () => {
    mocks.sendEmail.mockImplementationOnce(async (email) => {
      const pendingToken = new URLSearchParams(new URL(email.activationUrl).hash.slice(1)).get("token")!;
      expect(row?.state).toBe("SENDING");
      await expect(resendCognitoClientActivation(userId)).rejects.toMatchObject({ statusCode: 409 });
      await expect(activateCognitoClient({ token: pendingToken, password })).rejects.toMatchObject({ statusCode: 400 });
    });
    await expect(inviteCognitoClient({ name: "Cliente", email: "client@example.test", role: "CLIENT" })).resolves.toMatchObject({ invitationSent: true });
    expect(row?.state).toBe("PENDING");
  });

  it("preserves an invitation published before the database response was lost", async () => {
    const implementation = mocks.dynamoSend.getMockImplementation()!;
    mocks.dynamoSend.mockImplementation(async (command) => {
      const result = await implementation(command);
      if (command.input.UpdateExpression?.startsWith("SET #state = :pending")) throw new Error("Lost database response");
      return result;
    });
    await expect(inviteCognitoClient({ name: "Cliente", email: "client@example.test", role: "CLIENT" })).rejects.toMatchObject({ statusCode: 503 });
    expect(row?.state).toBe("PENDING");
    expect(mocks.cognitoSend.mock.calls.some(([command]) => command.constructor.name === "AdminDeleteUserCommand")).toBe(false);
    const email = mocks.sendEmail.mock.calls[0][0];
    const receivedToken = new URLSearchParams(new URL(email.activationUrl).hash.slice(1)).get("token")!;
    await expect(activateCognitoClient({ token: receivedToken, password })).resolves.toEqual({ activated: true });
  });

  it("publishes the profile together with the invitation and preserves both after a lost response", async () => {
    const implementation = mocks.dynamoSend.getMockImplementation()!;
    mocks.dynamoSend.mockImplementation(async (command) => {
      const result = await implementation(command);
      if (command.constructor.name === "TransactWriteCommand") throw new Error("Lost database response");
      return result;
    });
    await expect(inviteCognitoClient({
      name: "Cliente", email: "client@example.test", role: "CLIENT",
      profile: { cpf: "529.982.247-25", address: { city: "Recife" } }
    })).rejects.toMatchObject({ statusCode: 503 });
    expect(profileRow).toMatchObject({
      PK: `USER#${userId}`, SK: "CLIENT_PROFILE", version: 1,
      profile: { cpf: "52998224725", address: { city: "Recife" } }
    });
    expect(row?.state).toBe("PENDING");
    expect(mocks.cognitoSend.mock.calls.some(([command]) => command.constructor.name === "AdminDeleteUserCommand")).toBe(false);
    expect(mocks.sendEmail.mock.calls[0][0]).not.toHaveProperty("profile");
  });

  it("accepts the client password once and verifies email only after an atomic claim", async () => {
    await expect(activateCognitoClient({ token, password })).resolves.toEqual({ activated: true });
    expect(row?.state).toBe("ACTIVATED");
    expect(row?.tokenHash).toBeUndefined();
    const claim = mocks.dynamoSend.mock.calls.find(([command]) => command.input.UpdateExpression?.startsWith("SET #state = :processing"))?.[0];
    expect(claim.input.ConditionExpression).toBe("tokenHash = :hash AND expiresAt > :now AND #state = :pending");
    const passwordCommands = mocks.cognitoSend.mock.calls.filter(([command]) => command.constructor.name === "AdminSetUserPasswordCommand");
    expect(passwordCommands).toHaveLength(1);
    expect(passwordCommands[0][0].input).toMatchObject({ Password: password, Permanent: true });
    await expect(activateCognitoClient({ token, password })).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.cognitoSend.mock.calls.filter(([command]) => command.constructor.name === "AdminSetUserPasswordCommand")).toHaveLength(1);
  });

  it("uses the same atomic claim for the mailed password and browser link", async () => {
    const email = "client@example.test";
    const invite = await inviteCognitoClient({ name: "Cliente", email, role: "CLIENT" });
    const sent = mocks.sendEmail.mock.calls[0][0];
    expect(sent.temporaryPassword).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(JSON.stringify(invite)).not.toContain(sent.temporaryPassword);
    const firstAccess = { email, temporaryPassword: sent.temporaryPassword, password };
    await expect(activateCognitoClient({ ...firstAccess, email: "wrong@example.test" })).rejects.toMatchObject({ statusCode: 400 });
    await expect(activateCognitoClient(firstAccess)).resolves.toEqual({ activated: true });
    const sentToken = new URLSearchParams(new URL(sent.activationUrl).hash.slice(1)).get("token")!;
    await expect(activateCognitoClient({ token: sentToken, password })).rejects.toMatchObject({ statusCode: 400 });
  });

  it("allows only one of two concurrent requests to set the password", async () => {
    const results = await Promise.allSettled([activateCognitoClient({ token, password }), activateCognitoClient({ token, password })]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(mocks.cognitoSend.mock.calls.filter(([command]) => command.constructor.name === "AdminSetUserPasswordCommand")).toHaveLength(1);
  });

  it("rejects expired, wrong and privileged account tokens without setting a password", async () => {
    row!.expiresAt = Date.now() - 1;
    await expect(activateCognitoClient({ token, password })).rejects.toMatchObject({ statusCode: 400 });
    row!.expiresAt = Date.now() + 86400000;
    await expect(activateCognitoClient({ token: `${userId}.${"b".repeat(43)}`, password })).rejects.toMatchObject({ statusCode: 400 });
    groups = ["CLIENT", "ADMIN"];
    await expect(activateCognitoClient({ token, password })).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.cognitoSend.mock.calls.some(([command]) => command.constructor.name === "AdminSetUserPasswordCommand")).toBe(false);
  });

  it("does not reactivate disabled clients", async () => {
    enabled = false;
    await expect(activateCognitoClient({ token, password })).rejects.toMatchObject({ statusCode: 400 });
    expect(row?.state).toBe("PENDING");
  });

  it("never restores a consumed token after a provider error", async () => {
    mocks.cognitoSend.mockRejectedValueOnce(new Error("provider detail"));
    // Failure before the claim leaves the invitation untouched.
    await expect(activateCognitoClient({ token, password })).rejects.toMatchObject({ statusCode: 400 });
    const implementation = mocks.cognitoSend.getMockImplementation()!;
    mocks.cognitoSend.mockImplementation(async (command) => {
      if (command.constructor.name === "AdminSetUserPasswordCommand") throw new Error("provider detail");
      return implementation(command);
    });
    await expect(activateCognitoClient({ token, password })).rejects.toMatchObject({ statusCode: 503 });
    expect(row?.state).toBe("FAILED");
    await expect(activateCognitoClient({ token, password })).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rotates a pending or expired invitation and invalidates the previous link", async () => {
    row!.expiresAt = Date.now() - 1;
    await expect(resendCognitoClientActivation(userId)).resolves.toEqual({ sent: true });
    const email = mocks.sendEmail.mock.calls[0][0];
    const nextToken = new URLSearchParams(new URL(email.activationUrl).hash.slice(1)).get("token")!;
    expect(nextToken).not.toBe(token);
    expect(row?.tokenHash).toBe(hashActivationToken(nextToken));
    await expect(activateCognitoClient({ token, password })).rejects.toMatchObject({ statusCode: 400 });
    await expect(activateCognitoClient({ token: nextToken, password })).resolves.toEqual({ activated: true });
  });

  it("preserves the previous link if sending the replacement fails", async () => {
    const originalHash = row!.tokenHash;
    mocks.sendEmail.mockRejectedValue(new HttpError(503, "Email unavailable"));
    await expect(resendCognitoClientActivation(userId)).rejects.toMatchObject({ statusCode: 503 });
    expect(row?.tokenHash).toBe(originalHash);
    await expect(activateCognitoClient({ token, password })).resolves.toEqual({ activated: true });
  });

  it("recovers a crashed activation with a new token after the processing lease expires", async () => {
    row!.state = "PROCESSING";
    row!.processingExpiresAt = Date.now() + 120000;
    await expect(resendCognitoClientActivation(userId)).rejects.toMatchObject({ statusCode: 409 });
    row!.processingExpiresAt = Date.now() - 1;
    await expect(resendCognitoClientActivation(userId)).resolves.toEqual({ sent: true });
    expect(row?.state).toBe("PENDING");
    expect(row?.tokenHash).not.toBe(hashActivationToken(token));
    await expect(activateCognitoClient({ token, password })).rejects.toMatchObject({ statusCode: 400 });
  });

  it("can retry email delivery after recovering an interrupted activation", async () => {
    row!.state = "PROCESSING";
    row!.processingExpiresAt = Date.now() - 1;
    mocks.sendEmail.mockRejectedValueOnce(new HttpError(503, "Email unavailable"));
    await expect(resendCognitoClientActivation(userId)).rejects.toMatchObject({ statusCode: 503 });
    expect(row?.state).toBe("FAILED");
    await expect(resendCognitoClientActivation(userId)).resolves.toEqual({ sent: true });
    expect(row?.state).toBe("PENDING");
  });

  it("refuses administrator-defined client passwords and rolls back new users if email fails", async () => {
    await expect(inviteCognitoClient({ name: "Cliente", email: "client@example.test", role: "CLIENT", password })).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.cognitoSend).not.toHaveBeenCalled();
    mocks.sendEmail.mockRejectedValue(new HttpError(503, "Email unavailable"));
    await expect(inviteCognitoClient({ name: "Cliente", email: "client@example.test", role: "CLIENT" })).rejects.toMatchObject({ statusCode: 503 });
    expect(mocks.cognitoSend.mock.calls.some(([command]) => command.constructor.name === "AdminDeleteUserCommand")).toBe(true);
    expect(row).toBeUndefined();
  });

  it("enforces a persistent limit before expensive authentication operations", async () => {
    mocks.dynamoSend.mockRejectedValue(conditionalFailure());
    await expect(enforceActivationRateLimit("192.0.2.1")).rejects.toMatchObject({ statusCode: 429 });
    const input = mocks.dynamoSend.mock.calls[0][0].input;
    expect(input.Key.PK).not.toContain("192.0.2.1");
    expect(input.ConditionExpression).toContain("attempts < :max");
    expect(mocks.cognitoSend).not.toHaveBeenCalled();
  });
});
