import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { paginateAdminListGroupsForUser, paginateListUsers } from "@aws-sdk/client-cognito-identity-provider";
import { authenticate, hasRole } from "../auth/cognitoAuth.js";
import { readClientProfile, updateClientProfile } from "../data/clientProfiles.js";
import { cognito } from "../data/cognito.js";
import { parseClientProfileUpdate } from "../domain/clientProfile.js";
import { config } from "../shared/config.js";
import { errorResponse, HttpError, ok } from "../shared/http.js";

const requireClientAccount = async (userId: string) => {
  for await (const page of paginateListUsers({ client: cognito }, {
    UserPoolId: config.userPoolId,
    Filter: `sub = "${userId}"`
  })) {
    const user = page.Users?.find((candidate) => candidate.Attributes?.some(
      ({ Name, Value }) => Name === "sub" && Value === userId
    ));
    if (!user?.Username) continue;
    for await (const result of paginateAdminListGroupsForUser({ client: cognito }, {
      UserPoolId: config.userPoolId, Username: user.Username
    })) {
      if (result.Groups?.some((group) => group.GroupName === "CLIENT")) return;
    }
    break;
  }
  throw new HttpError(404, "Cliente não encontrado.");
};

const parseProfileBody = (event: APIGatewayProxyEventV2) => {
  let input: unknown;
  try {
    const body = event.isBase64Encoded ? Buffer.from(event.body ?? "", "base64").toString("utf8") : event.body ?? "";
    input = JSON.parse(body);
  } catch {
    throw new HttpError(400, "Informe os dados da ficha do cliente.");
  }
  return parseClientProfileUpdate(input);
};

export const handler = async (event: APIGatewayProxyEventV2) => {
  const requestId = event.requestContext.requestId;
  try {
    const actor = await authenticate(event.headers);
    if (!hasRole(actor, "ADMIN")) throw new HttpError(403, "Somente administradores podem acessar a ficha do cliente.");
    const userId = event.pathParameters?.userId ?? "";
    if (!/^[a-zA-Z0-9-]{1,128}$/.test(userId)) throw new HttpError(400, "Cliente inválido.");
    const method = event.requestContext.http.method;
    if (method !== "GET" && method !== "PUT") throw new HttpError(405, "Método inválido.");
    const next = method === "PUT" ? parseProfileBody(event) : undefined;
    await requireClientAccount(userId);
    const response = ok(next ? await updateClientProfile(userId, next) : await readClientProfile(userId), requestId);
    return { ...response, headers: { ...response.headers, "cache-control": "no-store" } };
  } catch (error) {
    return errorResponse(error, requestId);
  }
};
