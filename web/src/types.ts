export type TripStatus =
  | "DRAFT"
  | "CONFIRMED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED"
  | "BLOCKED";

export type TripCoordinates = {
  latitude?: number;
  longitude?: number;
};

export type TouristDestination = TripCoordinates & {
  destinationId: string;
  name: string;
  address: string;
};

export type TripRouteLeg = TripCoordinates & {
  legId: string;
  origin: string;
  destination: string;
  originLatitude?: number;
  originLongitude?: number;
  transport: "FLIGHT" | "CAR" | "BUS" | "TRAIN" | "BOAT" | "OTHER";
  date?: string;
  time?: string;
};

export type FlightSegment = {
  airline?: string;
  flightNumber?: string;
  origin?: string;
  destination?: string;
  departureDate?: string;
  departureTime?: string;
  arrivalDate?: string;
  arrivalTime?: string;
  departureTerminal?: string;
  arrivalTerminal?: string;
};

export type Trip = {
  tripId: string;
  title: string;
  destination: string;
  origin?: string;
  imageKey: string;
  destinationImageKey?: string;
  touristDestinations?: TouristDestination[];
  routeLegs?: TripRouteLeg[];
  imageUrl?: string;
  airportName?: string;
  airline?: string;
  flightNumber?: string;
  boardingDate?: string;
  boardingTime?: string;
  seat?: string;
  boardingGate?: string;
  flightStatus?: string;
  flightLocator?: string;
  flightSegments?: FlightSegment[];
  carryOnBaggage?: string;
  checkedBaggage?: string;
  hotelName?: string;
  hotelAddress?: string;
  hotelPhone?: string;
  hotelReservationCode?: string;
  hotelRoomType?: string;
  hotelRoomCount?: string;
  roomNumber?: string;
  floor?: string;
  checkInDate?: string;
  checkInTime?: string;
  checkOutDate?: string;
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
  startDate: string;
  endDate: string;
  status: TripStatus;
  clientId: string;
  buyerContactId?: string;
  clientName?: string;
  sellerId?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type UpsertTripInput = Omit<Trip, "tripId"> & { tripId?: string; expectedUpdatedAt?: string };

export type ExtractableTravelDocumentType = "FLIGHT" | "HOTEL" | "TRANSFER" | "INSURANCE";

export type TripTravelDetails = Partial<Pick<Trip,
  | "airportName"
  | "airline"
  | "flightNumber"
  | "boardingDate"
  | "boardingTime"
  | "seat"
  | "boardingGate"
  | "flightStatus"
  | "flightLocator"
  | "carryOnBaggage"
  | "checkedBaggage"
  | "hotelName"
  | "hotelAddress"
  | "hotelPhone"
  | "hotelReservationCode"
  | "hotelRoomType"
  | "hotelRoomCount"
  | "roomNumber"
  | "floor"
  | "checkInDate"
  | "checkInTime"
  | "checkOutDate"
  | "checkOutTime"
  | "insuranceProvider"
  | "insurancePlan"
  | "insuranceStartDate"
  | "insuranceEndDate"
  | "insuranceEmergencyPhone"
  | "insuranceCoverageSummary"
  | "transferProvider"
  | "transferDate"
  | "transferTime"
  | "transferPickupLocation"
  | "transferDropoffLocation"
  | "transferContact"
  | "transferReference"
>> & { flightSegments?: FlightSegment[] };

export type TravelDocument = {
  documentId: string;
  tripId: string;
  fileName: string;
  documentType: string;
  fileDataUrl?: string;
  mimeType?: string;
  contentType?: string;
  sizeBytes: number;
  status: "AVAILABLE" | "PENDING_UPLOAD" | "ARCHIVED";
  createdAt: string;
  updatedAt?: string;
};

export type ItineraryPace = "LEVE" | "EQUILIBRADO" | "INTENSO";

export type ItineraryActivityType =
  | "TOUR"
  | "RESTAURANT"
  | "TRANSFER"
  | "FREE_TIME"
  | "EXPERIENCE";

export type ItineraryActivity = {
  time: string;
  title: string;
  type: ItineraryActivityType;
  location: string;
  notes: string;
};

export type ItineraryDay = {
  date: string;
  title: string;
  summary: string;
  activities: ItineraryActivity[];
};

export type ItineraryRequest = {
  itineraryId: string;
  tripId: string;
  destination: string;
  destinationCity: string;
  destinationCountry: string;
  dayCount?: number;
  pace: ItineraryPace;
  interests: string[];
  notes: string;
  days: ItineraryDay[];
  createdAt: string;
  status: "DRAFT" | "REQUESTED";
};

export type Client = {
  clientId: string;
  name: string;
  email: string;
  phone: string;
  tripsCount: number;
  lastTripDate?: string;
  active?: boolean;
  passwordSetupRequired?: boolean;
};

export type AuthMode = "client" | "admin" | "seller";

export type AuthState = {
  mode: AuthMode;
  username: string;
  email: string;
  clientId: string;
  accessToken?: string;
  idToken?: string;
  expiresAt?: number;
  isRemote?: boolean;
};

export type PortalUser = AuthState & {
  active?: boolean;
  passwordSetupRequired?: boolean;
  createdAt?: string;
};
