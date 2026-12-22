export type CrmStage = "NEW" | "QUALIFIED" | "PREPARING" | "PROPOSAL_SENT" | "NEGOTIATION" | "WON" | "LOST";
export type CrmSource = "WHATSAPP" | "INSTAGRAM" | "REFERRAL" | "WEBSITE" | "RETURNING" | "OTHER";
export type CrmContact = {
  contactId: string;
  ownerId: string;
  name: string;
  email: string;
  phone: string;
  clientId?: string;
  createdAt: string;
  version?: number;
};
export type CrmOpportunity = {
  opportunityId: string;
  contactId: string;
  ownerId: string;
  title: string;
  destination: string;
  stage: CrmStage;
  source: CrmSource;
  budgetCents: number | null;
  tripId: string;
  tags: string[];
  notes: string;
  lossReason: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type CrmTask = {
  taskId: string;
  opportunityId: string;
  title: string;
  dueDate: string;
  status: "OPEN" | "DONE";
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type CrmEvent = {
  eventId: string;
  opportunityId: string;
  actorId: string;
  actorName: string;
  message: string;
  createdAt: string;
};
export type CrmState = {
  contacts: CrmContact[];
  opportunities: CrmOpportunity[];
  tasks: CrmTask[];
  events: CrmEvent[];
};
export type CrmSnapshot = CrmState & {
  members: Array<{ userId: string; name: string }>;
  clients: Array<{ clientId: string; name: string; email: string }>;
  trips: Array<{ tripId: string; title: string; clientId: string }>;
};
export type CreateOpportunityInput = {
  contactId?: string;
  contact?: { name: string; email?: string; phone?: string; clientId?: string };
  ownerId?: string;
  title: string;
  destination?: string;
  stage?: CrmStage;
  source?: CrmSource;
  budgetCents?: number | null;
  tripId?: string;
  tags?: string[];
  notes?: string;
  lossReason?: string;
  nextAction?: { title: string; dueDate: string };
};
export type CreateCrmContactInput = { name: string; email?: string; phone?: string; clientId?: string; ownerId?: string };
export type UpdateOpportunityInput = Partial<Omit<CreateOpportunityInput, "contact" | "contactId">> & { version: number };
export type CreateCrmTaskInput = { opportunityId: string; title: string; dueDate: string };
export type UpdateCrmTaskInput = Partial<Pick<CrmTask, "title" | "dueDate" | "status">> & { version: number; nextAction?: { title: string; dueDate: string } };
