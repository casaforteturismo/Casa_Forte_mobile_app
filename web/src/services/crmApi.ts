import { apiRequest } from "./portalApi";
import type { CrmSnapshot, CrmOpportunity, CrmTask, CreateOpportunityInput, UpdateOpportunityInput, CreateCrmTaskInput, UpdateCrmTaskInput } from "./generated/crm";

export const crmApi = {
  snapshot: async (token: string) => {
    const data = await apiRequest<CrmSnapshot>(token, "/crm");
    if (!data || ![data.contacts, data.opportunities, data.tasks, data.events, data.members, data.clients, data.trips].every(Array.isArray)) {
      throw new Error("Não foi possível carregar o CRM. Atualize a página e tente novamente.");
    }
    return data;
  },
  createOpportunity: (token: string, input: CreateOpportunityInput) => apiRequest<{ opportunity: CrmOpportunity }>(token, "/crm/opportunities", { method: "POST", body: JSON.stringify(input) }),
  updateOpportunity: (token: string, id: string, input: UpdateOpportunityInput) => apiRequest<{ opportunity: CrmOpportunity }>(token, `/crm/opportunities/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(input) }),
  createTask: (token: string, input: CreateCrmTaskInput) => apiRequest<{ task: CrmTask }>(token, "/crm/tasks", { method: "POST", body: JSON.stringify(input) }),
  updateTask: (token: string, id: string, input: UpdateCrmTaskInput) => apiRequest<{ task: CrmTask }>(token, `/crm/tasks/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(input) }),
};
