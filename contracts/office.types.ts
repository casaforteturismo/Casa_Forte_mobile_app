import type { CrmSnapshot } from "./crm";

export type Currency = "BRL" | "USD" | "EUR";
export type ServiceKind = "FLIGHT" | "HOTEL" | "TRANSFER" | "INSURANCE" | "TOUR" | "TRAIN" | "OTHER";
export type AgencySettings = {
  version: number;
  companyName: string;
  portalName: string;
  registrationNumber: string;
  logoUrl: string;
  primaryColor: string;
  secondaryColor: string;
  supportName: string;
  supportEmail: string;
  supportPhone: string;
  whatsappNumber: string;
  privacyUrl: string;
  about: string;
  itineraryIntroduction: string;
  satisfactionIntroduction: string;
  defaultDocumentStatus: "AVAILABLE" | "PENDING_UPLOAD";
  requireDocumentReview: boolean;
  notifyClientOnDocument: boolean;
  notifyClientOnTripChange: boolean;
  taskReminders: boolean;
  serviceReminders: boolean;
  postSaleDelayDays: number;
  timezone: string;
  financeUserIds: string[];
  catalogUserIds: string[];
  tags: string[];
  lossReasons: string[];
  textShortcuts: Array<{ title: string; content: string }>;
};
export type PublishedAgency = Pick<AgencySettings, "companyName" | "portalName" | "registrationNumber" | "logoUrl" | "primaryColor" | "secondaryColor" | "supportName" | "supportEmail" | "supportPhone" | "whatsappNumber" | "privacyUrl" | "about" | "itineraryIntroduction" | "satisfactionIntroduction" | "defaultDocumentStatus" | "requireDocumentReview" | "version">;
export type Supplier = {
  supplierId: string; name: string; kind: ServiceKind; email: string; phone: string;
  destinations: string[]; notes: string; active: boolean; version: number;
};
export type LibraryEntry = {
  entryId: string; title: string; kind: "DESTINATION" | "HOTEL" | "TOUR" | "RESTAURANT" | "ITINERARY" | "TEXT" | "CONTRACT";
  destination: string; content: string; tags: string[]; active: boolean; version: number;
};
export type ProposalItem = {
  itemId: string; kind: ServiceKind; title: string; description: string; quantity: number;
  unitPriceCents: number; costCents?: number; supplierId: string;
};
export type ProposalRevision = {
  revisionId: string; number: number; title: string; introduction: string;
  origin: string; destination: string; startDate: string; endDate: string; validUntil: string;
  currency: Currency; items: ProposalItem[]; discountCents: number; totalCents: number;
  inclusions: string; exclusions: string; terms: string;
  status: "DRAFT" | "SENT" | "ACCEPTED" | "DECLINED";
  acceptedBy: string; acceptedAt?: string; acceptanceMethod?: "PUBLIC_LINK" | "STAFF_RECORD";
  createdAt: string;
};
export type Proposal = {
  proposalId: string; opportunityId: string; revisions: ProposalRevision[];
  version: number; createdAt: string; updatedAt: string;
};
export type Sale = {
  saleId: string; proposalId: string; revisionId: string; opportunityId: string; contactId: string;
  ownerId: string; tripId: string; title: string; currency: Currency; totalCents: number;
  costCents?: number; commissionCents?: number; status: "CONFIRMED" | "CANCELLED";
  cancellationReason: string; version: number; createdAt: string;
};
export type Settlement = {
  settlementId: string; amountCents: number; paidOn: string; reference: string;
  createdBy: string; createdAt: string; reversedAt?: string; reversalReason?: string;
};
export type FinancialEntry = {
  entryId: string; saleId: string; ownerId: string; tripId: string;
  direction: "RECEIVABLE" | "PAYABLE"; category: "SALE" | "SUPPLIER" | "COMMISSION" | "REFUND" | "OTHER";
  title: string; counterparty: string; currency: Currency; amountCents: number; dueDate: string;
  status: "OPEN" | "CANCELLED"; settlements: Settlement[]; version: number;
  createdAt: string; cancellationReason: string;
};
export type Participant = {
  participantId: string; tripId: string; name: string; email: string; phone: string;
  portalUserId: string; role: "TRAVELER" | "BUYER" | "GROUP_LEADER";
  room: string; notes: string; active: boolean; version: number;
};
export type BookingService = {
  serviceId: string; tripId: string; kind: ServiceKind; title: string; description: string;
  supplierId: string; reference: string; date: string; time: string; timezone: string;
  address: string; latitude?: number; longitude?: number;
  endDate?: string; endTime?: string; endTimezone?: string;
  participantIds: string[]; status: "PENDING" | "CONFIRMED" | "CANCELLED";
  publicNotes: string; internalNotes: string; costCents?: number; currency: Currency;
  version: number;
};
export type OperationalChecklistItem = {
  itemId: string; tripId: string; title: string; done: boolean; required: boolean; assigneeId: string; version: number;
};
export type ItineraryActivity = { activityId: string; time: string; title: string; location: string; notes: string };
export type PublishedItinerary = { title: string; introduction: string; days: Array<{ date: string; title: string; activities: ItineraryActivity[] }>; publishedAt?: string; version: number };
export type TripOperation = {
  tripId: string; groupName: string; capacity: number | null; version: number;
  draftItinerary: PublishedItinerary; publishedItinerary?: PublishedItinerary;
};
export type ContractRecord = {
  contractId: string; saleId: string; templateId: string; title: string; content: string;
  status: "DRAFT" | "SENT" | "ACKNOWLEDGED" | "VOID";
  acknowledgedBy: string; acknowledgedAt?: string; createdAt: string; version: number;
};
export type PostSaleCase = {
  caseId: string; tripId: string; ownerId: string; contactId: string;
  status: "OPEN" | "RESOLVED"; subject: string; notes: string; nextContactDate: string;
  rating: number | null; feedback: string; respondedAt?: string; version: number; createdAt: string;
};
export type InboxNotification = {
  notificationId: string; userId: string; tripId: string; title: string; message: string;
  kind: "TASK" | "SERVICE" | "TRIP" | "DOCUMENT" | "POST_SALE";
  dedupeKey: string; createdAt: string; readAt?: string;
};
export type AuditRecord = { auditId: string; actorId: string; actorName: string; action: string; resourceId: string; createdAt: string };
export type SurveyResponse = { responseId: string; caseId: string; respondentId: string; respondentName: string; score: number; comment: string; createdAt: string };
export type SharedAccess = {
  shareId: string; kind: "PROPOSAL" | "CONTRACT" | "SURVEY"; resourceId: string;
  revisionId: string; tokenHash: string; expiresAt: string; revokedAt?: string; createdAt: string;
};
export type TravelerChecklist = { tripId: string; userId: string; items: Array<{ key: string; done: boolean }>; version: number };
export type OfficeState = {
  settings: AgencySettings; publishedSettings: AgencySettings;
  settingsHistory: Array<{ settings: AgencySettings; publishedAt: string; actorId: string }>;
  suppliers: Supplier[]; library: LibraryEntry[]; proposals: Proposal[]; sales: Sale[];
  financialEntries: FinancialEntry[]; participants: Participant[]; services: BookingService[];
  checklists: OperationalChecklistItem[]; operations: TripOperation[];
  contracts: ContractRecord[]; postSaleCases: PostSaleCase[]; notifications: InboxNotification[];
  shares: SharedAccess[]; audit: AuditRecord[]; travelerChecklists: TravelerChecklist[];
  surveyResponses: SurveyResponse[];
};
export type OfficeTrip = {
  tripId: string; title: string; destination: string; origin?: string; clientId: string; clientName?: string;
  buyerContactId?: string; sellerId?: string; startDate: string; endDate: string;
  status: "DRAFT" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "BLOCKED";
  imageKey?: string; destinationImageKey?: string; createdAt: string; updatedAt: string;
};
export type OfficeSnapshot = {
  permissions: { finance: boolean; catalog: boolean; settings: boolean };
  commercialOptions: Pick<AgencySettings, "tags" | "lossReasons" | "textShortcuts">;
  agency: PublishedAgency; settings?: AgencySettings;
  settingsHistory: Array<{ version: number; companyName: string; publishedAt: string }>;
  crm: CrmSnapshot; trips: OfficeTrip[];
  suppliers: Supplier[]; library: LibraryEntry[]; proposals: Proposal[]; sales: Sale[];
  financialEntries: FinancialEntry[]; participants: Participant[]; services: BookingService[];
  checklists: OperationalChecklistItem[]; operations: TripOperation[];
  contracts: ContractRecord[]; postSaleCases: PostSaleCase[];
  notifications: InboxNotification[]; audit: AuditRecord[];
  surveyResponses: SurveyResponse[];
  documents: Array<{ documentId: string; tripId: string; fileName: string; status: string; audience: "TRIP" | "PARTICIPANTS"; participantIds: string[]; updatedAt: string }>;
};
export type TravelerExperience = {
  tripId: string; groupName: string; participants: Array<Pick<Participant, "participantId" | "name" | "role" | "room">>;
  services: Array<Omit<BookingService, "internalNotes" | "costCents" | "supplierId">>;
  itinerary?: PublishedItinerary; checklist: TravelerChecklist;
  surveys: Array<{ caseId: string; responded: boolean }>; notifications: InboxNotification[];
};
export type OfficeCommand =
  | "settings.save" | "settings.publish" | "settings.restore" | "contact.create" | "contact.update"
  | "supplier.save" | "library.save" | "proposal.save" | "proposal.share" | "proposal.accept" | "proposal.convert"
  | "sale.cancel" | "finance.create" | "finance.settle" | "finance.reverse" | "finance.cancel" | "finance.split"
  | "participant.save" | "service.save" | "checklist.save" | "operation.save" | "itinerary.save" | "itinerary.publish"
  | "document.audience" | "contract.create" | "contract.share" | "contract.acknowledge" | "contract.void"
  | "postsale.save" | "postsale.share" | "automations.run" | "notification.read";
export type OfficeCommandResult = { snapshot: OfficeSnapshot; result: Record<string, unknown> };
