import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { ulid } from "ulid";
import { z } from "zod";
import { authenticate, hasRole } from "../auth/cognitoAuth.js";
import { dynamo } from "../data/dynamo.js";
import { resolveDestinationImage } from "../domain/destinationImages.js";
import { touristDestinationsSchema, validateTouristCoordinates } from "../domain/touristDestinations.js";
import { nextTripUpdateTime, parseTripRoute, tripEditConflict } from "../domain/tripRoute.js";
import { validateTripPeriod } from "../domain/tripDates.js";
import { toTripDto, type Trip, type TripStatus } from "../domain/trips.js";
import { config } from "../shared/config.js";
import { created, errorResponse, HttpError, ok } from "../shared/http.js";

const tripStatuses = [
  "DRAFT",
  "CONFIRMED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "BLOCKED"
] as const satisfies readonly TripStatus[];

const optionalText = z.string().trim().max(180).optional();

const upsertTripSchema = z.object({
  tripId: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().min(1).max(180),
  destination: z.string().trim().min(1).max(180),
  origin: z.string().trim().min(1).max(180).optional(),
  touristDestinations: touristDestinationsSchema.optional(),
  routeLegs: z.unknown().optional(),
  expectedUpdatedAt: z.string().max(40).optional(),
  destinationImageKey: optionalText,
  imageKey: optionalText,
  imageUrl: z.string().trim().url().optional(),
  airportName: optionalText,
  airline: optionalText,
  boardingDate: optionalText,
  boardingTime: optionalText,
  flightNumber: optionalText,
  seat: optionalText,
  boardingGate: optionalText,
  flightStatus: optionalText,
  roomNumber: optionalText,
  floor: optionalText,
  hotelName: optionalText,
  checkInDate: optionalText,
  checkOutDate: optionalText,
  transferProvider: optionalText,
  transferDate: optionalText,
  transferTime: optionalText,
  transferPickupLocation: optionalText,
  transferDropoffLocation: optionalText,
  transferContact: optionalText,
  transferReference: optionalText,
  startDate: z.string().trim().min(1).max(20),
  endDate: z.string().trim().min(1).max(20),
  status: z.enum(tripStatuses),
  clientId: z.string().trim().min(1).max(120),
  clientName: optionalText,
  sellerId: z.string().trim().min(1).max(120).optional()
});

const parseJsonBody = (body?: string) => {
  if (!body) {
    throw new HttpError(400, "Request body is required");
  }

  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, "Request body must be valid JSON");
  }
};

const sellerOwnsClient = async (sellerId: string, clientId: string) => {
  let exclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const result = await dynamo.send(
      new QueryCommand({
        TableName: config.tableName,
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :clientPk AND begins_with(GSI1SK, :tripPrefix)",
        FilterExpression: "entityType = :tripEntity AND sellerId = :sellerId",
        ExpressionAttributeValues: {
          ":clientPk": `USER#${clientId}`,
          ":tripPrefix": "TRIP#",
          ":tripEntity": "Trip",
          ":sellerId": sellerId
        },
        Limit: 100,
        ExclusiveStartKey: exclusiveStartKey
      })
    );

    if ((result.Items ?? []).some((item) => item.entityType === "Trip" && item.sellerId === sellerId)) {
      return true;
    }

    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return false;
};

export const handler = async (event: APIGatewayProxyEventV2) => {
  const requestId = event.requestContext.requestId;

  try {
    const user = await authenticate(event.headers);

    if (!hasRole(user, "ADMIN") && !hasRole(user, "SELLER")) {
      throw new HttpError(403, "User is not allowed to manage trips");
    }

    const payload = upsertTripSchema.parse(parseJsonBody(event.body));
    validateTripPeriod(payload.startDate, payload.endDate);
    const tripId = payload.tripId ?? ulid();
    const existingTrip = payload.tripId
      ? ((await dynamo.send(
          new GetCommand({
            TableName: config.tableName,
            ConsistentRead: true,
            Key: {
              PK: `TRIP#${tripId}`,
              SK: "META"
            }
          })
        )).Item as Trip | undefined)
      : undefined;
    const sellerId = hasRole(user, "SELLER")
      ? user.userId
      : payload.sellerId ?? existingTrip?.sellerId;
    const destinationImage = resolveDestinationImage(payload);
    const destinationImageKey =
      payload.destinationImageKey ?? payload.imageKey ?? destinationImage?.key;
    const imageUrl = payload.imageUrl ?? destinationImage?.imageUrl;

    if (payload.tripId && (!existingTrip || existingTrip.entityType !== "Trip")) {
      throw new HttpError(404, "Trip not found");
    }

    if (payload.tripId && hasRole(user, "SELLER") && existingTrip?.sellerId !== user.userId) {
      throw new HttpError(403, "Seller cannot update trips assigned to another seller");
    }

    if (
      payload.tripId &&
      hasRole(user, "SELLER") &&
      existingTrip?.clientId !== payload.clientId
    ) {
      throw new HttpError(403, "Seller cannot change the client assigned to a trip");
    }

    if (
      !payload.tripId &&
      hasRole(user, "SELLER") &&
      !(await sellerOwnsClient(user.userId, payload.clientId))
    ) {
      throw new HttpError(403, "Seller can only create trips for clients in their portfolio");
    }

    if (hasRole(user, "SELLER") && payload.sellerId && payload.sellerId !== user.userId) {
      throw new HttpError(403, "Seller cannot assign trips to another seller");
    }

    if (payload.expectedUpdatedAt !== undefined && payload.expectedUpdatedAt !== existingTrip?.updatedAt) {
      throw tripEditConflict();
    }
    const previousRoute = existingTrip?.routeLegs ?? [];
    const periodChanged = existingTrip && (existingTrip.startDate !== payload.startDate || existingTrip.endDate !== payload.endDate);
    const routeLegs = payload.routeLegs !== undefined || periodChanged
      ? parseTripRoute(payload.routeLegs === undefined ? previousRoute : payload.routeLegs, payload.startDate, payload.endDate, previousRoute)
      : previousRoute;
    if (hasRole(user, "ADMIN") && payload.touristDestinations) {
      validateTouristCoordinates(payload.touristDestinations, existingTrip?.touristDestinations);
    }
    const now = nextTripUpdateTime(existingTrip?.updatedAt);

    const trip: Trip = {
      PK: `TRIP#${tripId}`,
      SK: "META",
      entityType: "Trip",
      tripId,
      title: payload.title,
      destination: payload.destination,
      origin: payload.origin ?? existingTrip?.origin,
      routeLegs,
      touristDestinations: hasRole(user, "ADMIN")
        ? payload.touristDestinations ?? existingTrip?.touristDestinations ?? []
        : existingTrip?.touristDestinations ?? [],
      destinationImageKey,
      imageKey: destinationImageKey,
      imageUrl,
      airportName: payload.airportName ?? existingTrip?.airportName,
      airline: payload.airline ?? existingTrip?.airline,
      boardingDate: payload.boardingDate ?? existingTrip?.boardingDate,
      boardingTime: payload.boardingTime ?? existingTrip?.boardingTime,
      flightNumber: payload.flightNumber ?? existingTrip?.flightNumber,
      seat: payload.seat ?? existingTrip?.seat,
      boardingGate: payload.boardingGate ?? existingTrip?.boardingGate,
      flightStatus: payload.flightStatus ?? existingTrip?.flightStatus,
      flightLocator: existingTrip?.flightLocator,
      flightSegments: existingTrip?.flightSegments,
      carryOnBaggage: existingTrip?.carryOnBaggage,
      checkedBaggage: existingTrip?.checkedBaggage,
      roomNumber: payload.roomNumber ?? existingTrip?.roomNumber,
      floor: payload.floor ?? existingTrip?.floor,
      hotelName: payload.hotelName ?? existingTrip?.hotelName,
      checkInDate: payload.checkInDate ?? existingTrip?.checkInDate,
      checkOutDate: payload.checkOutDate ?? existingTrip?.checkOutDate,
      hotelAddress: existingTrip?.hotelAddress,
      hotelPhone: existingTrip?.hotelPhone,
      hotelReservationCode: existingTrip?.hotelReservationCode,
      hotelRoomType: existingTrip?.hotelRoomType,
      hotelRoomCount: existingTrip?.hotelRoomCount,
      checkInTime: existingTrip?.checkInTime,
      checkOutTime: existingTrip?.checkOutTime,
      insuranceProvider: existingTrip?.insuranceProvider,
      insurancePlan: existingTrip?.insurancePlan,
      insuranceStartDate: existingTrip?.insuranceStartDate,
      insuranceEndDate: existingTrip?.insuranceEndDate,
      insuranceEmergencyPhone: existingTrip?.insuranceEmergencyPhone,
      insuranceCoverageSummary: existingTrip?.insuranceCoverageSummary,
      transferProvider: payload.transferProvider ?? existingTrip?.transferProvider,
      transferDate: payload.transferDate ?? existingTrip?.transferDate,
      transferTime: payload.transferTime ?? existingTrip?.transferTime,
      transferPickupLocation: payload.transferPickupLocation ?? existingTrip?.transferPickupLocation,
      transferDropoffLocation: payload.transferDropoffLocation ?? existingTrip?.transferDropoffLocation,
      transferContact: payload.transferContact ?? existingTrip?.transferContact,
      transferReference: payload.transferReference ?? existingTrip?.transferReference,
      startDate: payload.startDate,
      endDate: payload.endDate,
      status: payload.status,
      clientId: payload.clientId,
      clientName: payload.clientName,
      sellerId,
      createdAt: existingTrip?.createdAt ?? now,
      updatedAt: now,
      GSI1PK: `USER#${payload.clientId}`,
      GSI1SK: `TRIP#${payload.startDate}#${tripId}`,
      ...(sellerId
        ? {
            GSI2PK: `SELLER#${sellerId}`,
            GSI2SK: `TRIP#${payload.startDate}#${tripId}`
          }
        : {}),
      GSI3PK: `STATUS#${payload.status}`,
      GSI3SK: `TRIP#${payload.startDate}#${tripId}`
    };

    await dynamo.send(
      new PutCommand({
        TableName: config.tableName,
        Item: trip,
        ...(existingTrip?.updatedAt ? {
          ConditionExpression: "updatedAt = :updatedAt",
          ExpressionAttributeValues: { ":updatedAt": existingTrip.updatedAt }
        } : {
          ConditionExpression: existingTrip ? "attribute_exists(PK) AND attribute_not_exists(updatedAt)" : "attribute_not_exists(PK)"
        })
      })
    );

    const response = { trip: toTripDto(trip) };

    return payload.tripId ? ok(response, requestId) : created(response, requestId);
  } catch (error) {
    if (error instanceof Error && error.name === "ConditionalCheckFailedException") {
      return errorResponse(tripEditConflict(), requestId);
    }
    if (error instanceof z.ZodError) {
      return errorResponse(new HttpError(400, "Invalid request payload", error.flatten()), requestId);
    }

    return errorResponse(error, requestId);
  }
};
