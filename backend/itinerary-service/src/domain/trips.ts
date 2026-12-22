import { GetCommand } from "@aws-sdk/lib-dynamodb";
import { hasRole, type AuthenticatedUser } from "../auth/cognitoAuth.js";
import { dynamo } from "../data/dynamo.js";
import { config } from "../shared/config.js";
import { HttpError } from "../shared/http.js";
import type { FlightSegment } from "./travelDetails.js";
import type { TouristDestination } from "./touristDestinations.js";
import type { TripRouteLeg } from "./tripRoute.js";

export type TripStatus =
  | "DRAFT"
  | "CONFIRMED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED"
  | "BLOCKED";

export type Trip = {
  PK: string;
  SK: "META";
  entityType: "Trip";
  tripId: string;
  clientId: string;
  clientName?: string;
  sellerId?: string;
  status: TripStatus;
  destination?: string;
  origin?: string;
  touristDestinations?: TouristDestination[];
  routeLegs?: TripRouteLeg[];
  destinationImageKey?: string;
  imageUrl?: string;
  imageKey?: string;
  airportName?: string;
  airline?: string;
  boardingDate?: string;
  boardingTime?: string;
  flightNumber?: string;
  seat?: string;
  boardingGate?: string;
  flightStatus?: string;
  flightLocator?: string;
  flightSegments?: FlightSegment[];
  carryOnBaggage?: string;
  checkedBaggage?: string;
  roomNumber?: string;
  floor?: string;
  hotelName?: string;
  checkInDate?: string;
  checkOutDate?: string;
  hotelAddress?: string;
  hotelPhone?: string;
  hotelReservationCode?: string;
  hotelRoomType?: string;
  hotelRoomCount?: string;
  checkInTime?: string;
  checkOutTime?: string;
  insuranceProvider?: string;
  insurancePlan?: string;
  insuranceStartDate?: string;
  insuranceEndDate?: string;
  insuranceEmergencyPhone?: string;
  insuranceCoverageSummary?: string;
  transferProvider?: string;
  transferDate?: string;
  transferTime?: string;
  transferPickupLocation?: string;
  transferDropoffLocation?: string;
  transferContact?: string;
  transferReference?: string;
  startDate?: string;
  endDate?: string;
  title?: string;
  createdAt?: string;
  updatedAt?: string;
  GSI1PK?: string;
  GSI1SK?: string;
  GSI2PK?: string;
  GSI2SK?: string;
  GSI3PK?: string;
  GSI3SK?: string;
};

export const mutableTripStatuses = ["DRAFT", "CONFIRMED", "IN_PROGRESS"] as const;

export const getTrip = async (tripId: string): Promise<Trip> => {
  const result = await dynamo.send(
    new GetCommand({
      TableName: config.tableName,
      Key: {
        PK: `TRIP#${tripId}`,
        SK: "META"
      }
    })
  );

  if (!result.Item || result.Item.entityType !== "Trip") {
    throw new HttpError(404, "Trip not found");
  }

  return result.Item as Trip;
};

export const toTripDto = (trip: Trip) => ({
  tripId: trip.tripId,
  title: trip.title,
  destination: trip.destination,
  origin: trip.origin,
  touristDestinations: trip.touristDestinations ?? [],
  routeLegs: trip.routeLegs ?? [],
  destinationImageKey: trip.destinationImageKey ?? trip.imageKey,
  imageKey: trip.imageKey ?? trip.destinationImageKey,
  imageUrl: trip.imageUrl,
  airportName: trip.airportName,
  airline: trip.airline,
  boardingDate: trip.boardingDate,
  boardingTime: trip.boardingTime,
  flightNumber: trip.flightNumber,
  seat: trip.seat,
  boardingGate: trip.boardingGate,
  flightStatus: trip.flightStatus,
  flightLocator: trip.flightLocator,
  flightSegments: trip.flightSegments,
  carryOnBaggage: trip.carryOnBaggage,
  checkedBaggage: trip.checkedBaggage,
  roomNumber: trip.roomNumber,
  floor: trip.floor,
  hotelName: trip.hotelName,
  checkInDate: trip.checkInDate,
  checkOutDate: trip.checkOutDate,
  hotelAddress: trip.hotelAddress,
  hotelPhone: trip.hotelPhone,
  hotelReservationCode: trip.hotelReservationCode,
  hotelRoomType: trip.hotelRoomType,
  hotelRoomCount: trip.hotelRoomCount,
  checkInTime: trip.checkInTime,
  checkOutTime: trip.checkOutTime,
  insuranceProvider: trip.insuranceProvider,
  insurancePlan: trip.insurancePlan,
  insuranceStartDate: trip.insuranceStartDate,
  insuranceEndDate: trip.insuranceEndDate,
  insuranceEmergencyPhone: trip.insuranceEmergencyPhone,
  insuranceCoverageSummary: trip.insuranceCoverageSummary,
  transferProvider: trip.transferProvider,
  transferDate: trip.transferDate,
  transferTime: trip.transferTime,
  transferPickupLocation: trip.transferPickupLocation,
  transferDropoffLocation: trip.transferDropoffLocation,
  transferContact: trip.transferContact,
  transferReference: trip.transferReference,
  startDate: trip.startDate,
  endDate: trip.endDate,
  status: trip.status,
  clientId: trip.clientId,
  clientName: trip.clientName,
  sellerId: trip.sellerId,
  createdAt: trip.createdAt,
  updatedAt: trip.updatedAt
});

export const canAccessTrip = (user: AuthenticatedUser, trip: Trip) => {
  if (hasRole(user, "ADMIN")) {
    return true;
  }

  if (hasRole(user, "SELLER") && trip.sellerId === user.userId) {
    return true;
  }

  return hasRole(user, "CLIENT") && trip.clientId === user.userId;
};

export const assertCanAccessTrip = (user: AuthenticatedUser, trip: Trip) => {
  if (!canAccessTrip(user, trip)) {
    throw new HttpError(403, "User is not allowed to access this trip");
  }
};

export const assertCanManageTripDocuments = (user: AuthenticatedUser, trip: Trip) => {
  if (hasRole(user, "ADMIN")) {
    return;
  }

  if (hasRole(user, "SELLER") && trip.sellerId === user.userId) {
    return;
  }

  throw new HttpError(403, "User is not allowed to manage documents for this trip");
};

export const assertTripAllowsChanges = (trip: Trip) => {
  if (!mutableTripStatuses.includes(trip.status as (typeof mutableTripStatuses)[number])) {
    throw new HttpError(409, `Trip status ${trip.status} does not allow itinerary changes`);
  }
};

export const assertTripAllowsDocumentUpload = (trip: Trip) => {
  if (!mutableTripStatuses.includes(trip.status as (typeof mutableTripStatuses)[number])) {
    throw new HttpError(409, `Trip status ${trip.status} does not allow document uploads`);
  }
};

export const buildTripMutationCondition = (trip: Trip) => {
  const expressionAttributeValues: Record<string, unknown> = {
    ":draftStatus": mutableTripStatuses[0],
    ":confirmedStatus": mutableTripStatuses[1],
    ":inProgressStatus": mutableTripStatuses[2],
    ":clientId": trip.clientId
  };
  const sellerCondition = trip.sellerId
    ? "sellerId = :sellerId"
    : "attribute_not_exists(sellerId)";

  if (trip.sellerId) {
    expressionAttributeValues[":sellerId"] = trip.sellerId;
  }

  return {
    conditionExpression: [
      "attribute_exists(PK)",
      "attribute_exists(SK)",
      "#status IN (:draftStatus, :confirmedStatus, :inProgressStatus)",
      "clientId = :clientId",
      sellerCondition
    ].join(" AND "),
    expressionAttributeNames: {
      "#status": "status"
    },
    expressionAttributeValues
  };
};
