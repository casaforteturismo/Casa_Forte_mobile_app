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
  title?: string;
  destination?: string;
  origin?: string;
  touristDestinations?: TouristDestination[];
  routeLegs?: TripRouteLeg[];
  destinationImageKey?: string;
  imageKey?: string;
  imageUrl?: string;
  airportName?: string;
  airline?: string;
  boardingDate?: string;
  boardingTime?: string;
  flightNumber?: string;
  flightLocator?: string;
  flightSegments?: FlightSegment[];
  carryOnBaggage?: string;
  checkedBaggage?: string;
  seat?: string;
  boardingGate?: string;
  flightStatus?: string;
  roomNumber?: string;
  floor?: string;
  hotelName?: string;
  hotelAddress?: string;
  hotelPhone?: string;
  hotelReservationCode?: string;
  hotelRoomType?: string;
  hotelRoomCount?: string;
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
  startDate?: string;
  endDate?: string;
  status: TripStatus;
  clientId: string;
  clientName?: string;
  sellerId?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type ListTripsResponse = {
  trips: Trip[];
};

export type ApiResponse<T> = {
  success: boolean;
  data: T;
  requestId?: string;
};
