import { GetCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import type { ClientProfileState } from "../contracts/clientActivation.js";
import { clientActivationKey } from "../domain/clientActivation.js";
import { profileConflict } from "../domain/clientProfile.js";
import { config } from "../shared/config.js";
import { dynamo } from "./dynamo.js";

const profileKey = (userId: string) => ({ PK: `USER#${userId}`, SK: "CLIENT_PROFILE" });

export const clientProfileItem = (userId: string, state: ClientProfileState) => ({
  ...profileKey(userId),
  ...state
});

export const readClientProfile = async (userId: string): Promise<ClientProfileState> => {
  const result = await dynamo.send(new GetCommand({
    TableName: config.tableName, Key: profileKey(userId), ConsistentRead: true
  }));
  const stored = result.Item as ClientProfileState | undefined;
  return stored ? { profile: stored.profile, version: stored.version } : { profile: {}, version: 0 };
};

export const updateClientProfile = async (userId: string, current: ClientProfileState): Promise<ClientProfileState> => {
  const next = { profile: current.profile, version: current.version + 1 };
  try {
    await dynamo.send(new TransactWriteCommand({
      TransactItems: [
        {
          ConditionCheck: {
            TableName: config.tableName,
            Key: clientActivationKey(userId),
            ConditionExpression: "attribute_not_exists(PK) OR (#state <> :sending AND #state <> :deleting)",
            ExpressionAttributeNames: { "#state": "state" },
            ExpressionAttributeValues: { ":sending": "SENDING", ":deleting": "DELETING" }
          }
        },
        {
          Put: {
            TableName: config.tableName,
            Item: clientProfileItem(userId, next),
            ...(current.version === 0
              ? { ConditionExpression: "attribute_not_exists(PK)" }
              : { ConditionExpression: "version = :version", ExpressionAttributeValues: { ":version": current.version } })
          }
        }
      ]
    }));
  } catch (error) {
    if (error instanceof Error && error.name === "TransactionCanceledException") throw profileConflict();
    throw error;
  }
  return next;
};
