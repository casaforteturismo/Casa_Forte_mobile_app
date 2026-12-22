import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest, PortalApiError } from "../src/services/portalApi";

afterEach(() => vi.unstubAllGlobals());
describe("respostas da API do portal", () => {
  it.each([null, {}, { success: true }])("rejeita um envelope inválido sem deixar os componentes usarem dados indefinidos: %j", async (body) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body }));
    await expect(apiRequest("token", "/trips")).rejects.toMatchObject({ status: 502 });
  });
  it("preserva a mensagem e o status de uma recusa de permissão", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ success: false, error: { message: "Sem acesso à carteira" } }) }));
    await expect(apiRequest("token", "/office")).rejects.toEqual(new PortalApiError("Sem acesso à carteira", 403));
  });
  it("retorna os dados de uma resposta válida", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true, data: { trips: [] } }) }));
    await expect(apiRequest("token", "/trips")).resolves.toEqual({ trips: [] });
  });
});
