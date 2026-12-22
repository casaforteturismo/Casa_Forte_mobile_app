import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { startCrmFixture } from "./local-crm-fixture.mjs";

const requireWeb = createRequire(new URL("../../web/package.json", import.meta.url));
const { chromium } = process.env.CRM_PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(resolve(process.env.CRM_PLAYWRIGHT_MODULE)))
  : requireWeb("playwright-core");
const fixture = await startCrmFixture();
const { url, account } = fixture;
const errors = [];
let browser;
const request = async (path, token, body, method = body === undefined ? "GET" : "POST") => {
  const response = await fetch(url + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const payload = await response.json();
  assert(response.ok, `${path}: ${response.status} ${payload.error?.message ?? ""}`);
  return payload.data;
};
const signIn = async (page, credentials) => {
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url + "/login");
  await page.getByPlaceholder("seu.email@exemplo.com").fill(credentials.email);
  await page.getByPlaceholder("Digite sua senha").fill(credentials.password);
  await page.getByRole("button", { name: "Entrar no portal", exact: true }).click();
  await page.waitForURL(/\/admin$/);
};
try {
  browser = await chromium.launch(process.env.CRM_BROWSER_EXECUTABLE ? { executablePath: process.env.CRM_BROWSER_EXECUTABLE, headless: true } : { channel: "msedge", headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.route("https://photon.komoot.io/**", (route) => route.fulfill({ json: { features: [] } }));
  const { accessToken: token } = await request("/auth/login", undefined, account);
  const snapshot = () => request("/crm", token);
  await signIn(page, account);
  await page.goto(url + "/admin/contacts");
  await page.getByRole("button", { name: "Novo contato", exact: true }).click();
  let form = page.getByRole("dialog", { name: "Novo contato", exact: true });
  await form.getByLabel("Nome do contato", { exact: true }).fill("Contato CRM QA");
  await form.getByLabel("E-mail", { exact: true }).fill("contato-qa@example.test");
  await form.getByLabel("Telefone / WhatsApp", { exact: true }).fill("81999991234");
  await form.getByRole("button", { name: "Salvar", exact: true }).click();
  await form.waitFor({ state: "hidden" });
  let crm = await snapshot();
  assert.equal(crm.contacts.length, 1);
  assert.equal(crm.opportunities.length, 0);
  assert.equal((await request("/users?role=CLIENT", token)).users.length, 0);
  await page.getByRole("link", { name: "Abrir relacionamento", exact: true }).click();
  await page.getByRole("button", { name: "Nova oportunidade", exact: true }).click();
  form = page.getByRole("dialog", { name: "Nova oportunidade", exact: true });
  assert.equal(await form.getByLabel("Contato", { exact: true }).inputValue(), crm.contacts[0].contactId);
  await form.getByLabel("Título da oportunidade", { exact: true }).fill("Viagem CRM QA");
  await form.getByRole("button", { name: "Criar oportunidade", exact: true }).click();
  await form.waitFor({ state: "hidden" });
  assert.equal((await snapshot()).contacts.length, 1);
  console.log("PASS: contato independente, criação de oportunidade e reaproveitamento sem conta no portal.");

  await page.getByRole("button", { name: "Viagem CRM QA Contato CRM QA", exact: true }).click();
  await page.getByRole("button", { name: "Concluir e agendar retorno para Retornar ao cliente", exact: true }).click();
  form = page.getByRole("dialog");
  await form.getByLabel("Próxima ação", { exact: true }).fill("Conferir orçamento QA");
  await form.getByRole("button", { name: "Concluir e agendar", exact: true }).click();
  await form.waitFor({ state: "hidden" });
  crm = await snapshot();
  assert.equal(crm.tasks.filter((task) => task.status === "DONE").length, 1);
  assert.equal(crm.tasks.filter((task) => task.status === "OPEN").length, 1);

  await page.getByRole("button", { name: "Viagem CRM QA Contato CRM QA", exact: true }).click();
  await page.getByRole("button", { name: "Editar oportunidade", exact: true }).click();
  form = page.getByRole("dialog", { name: "Editar oportunidade", exact: true });
  await form.getByLabel("Agendar próximo retorno ao salvar", { exact: true }).check();
  await form.getByLabel("O que precisa ser feito?", { exact: true }).fill("Enviar proposta QA");
  await form.getByRole("button", { name: "Salvar alterações", exact: true }).click();
  await form.waitFor({ state: "hidden" });
  crm = await snapshot();
  assert.equal(crm.tasks.filter((task) => task.status === "OPEN").length, 2);
  console.log("PASS: concluir e agendar retorno e agendamento junto da edição da oportunidade.");

  await page.getByRole("button", { name: "Viagem CRM QA Contato CRM QA", exact: true }).click();
  await page.getByRole("button", { name: "Editar oportunidade", exact: true }).click();
  form = page.getByRole("dialog", { name: "Editar oportunidade", exact: true });
  const item = crm.opportunities[0];
  await request(`/crm/opportunities/${item.opportunityId}`, token, { version: item.version, notes: "Versão atualizada em outra sessão" }, "PUT");
  await form.getByLabel("Observações internas", { exact: true }).fill("Edição antiga que não deve sobrescrever");
  await form.getByRole("button", { name: "Salvar alterações", exact: true }).click();
  await form.getByRole("button", { name: "Descartar edição e atualizar CRM", exact: true }).click();
  await form.waitFor({ state: "hidden" });
  assert.equal((await snapshot()).opportunities[0].notes, "Versão atualizada em outra sessão");
  console.log("PASS: conflito de versões preserva o registro e oferece recuperação na interface.");

  for (const task of (await snapshot()).tasks.filter((task) => task.status === "OPEN")) await request(`/crm/tasks/${task.taskId}`, token, { version: task.version, status: "DONE" }, "PUT");
  await page.goto(url + "/admin");
  await page.getByRole("link", { name: /Sem próxima ação.*1.*Abrir registros/ }).click();
  assert.equal(await page.getByLabel("Acompanhamento", { exact: true }).inputValue(), "NO_ACTION");
  await page.getByRole("button", { name: "Viagem CRM QA Contato CRM QA", exact: true }).waitFor();
  await page.getByRole("link", { name: "Agenda de tarefas", exact: true }).click();
  assert.equal(await page.getByLabel("Situação da tarefa", { exact: true }).inputValue(), "OPEN");
  console.log("PASS: painel abre os registros correspondentes e filtros reiniciam ao trocar de módulo.");

  await page.goto(url + "/admin/contacts");
  await page.getByRole("button", { name: "Novo contato", exact: true }).click();
  form = page.getByRole("dialog", { name: "Novo contato", exact: true });
  await form.getByLabel("Nome do contato", { exact: true }).fill("Contato de resposta concorrente");
  let releaseSnapshot;
  const heldSnapshot = new Promise((done) => { releaseSnapshot = done; });
  let captured;
  const snapshotCaptured = new Promise((done) => { captured = done; });
  const hold = async (route) => { const response = await route.fetch(); captured(); await heldSnapshot; await route.fulfill({ response }); };
  await page.route(url + "/office", hold, { times: 1 });
  await page.evaluate(() => document.querySelector('[aria-label="Atualizar contatos"]').click());
  await snapshotCaptured;
  await form.getByRole("button", { name: "Salvar", exact: true }).click();
  await form.waitFor({ state: "hidden" });
  releaseSnapshot();
  await page.unroute(url + "/office", hold);
  await page.getByRole("heading", { name: "Contato de resposta concorrente", exact: true }).waitFor();
  console.log("PASS: uma resposta antiga não remove o contato recém-salvo.");

  const seller = { email: "seller-qa@example.test", password: "SellerLocalQa#2026" };
  await request("/users", token, { ...seller, name: "Consultora QA", role: "SELLER" });
  const sellerToken = (await request("/auth/login", undefined, seller)).accessToken;
  await request("/office/commands", sellerToken, { command: "contact.create", payload: { name: "Contato exclusivo da consultora" } });
  const sellerPage = await browser.newPage();
  await signIn(sellerPage, seller);
  await sellerPage.goto(url + "/admin/contacts");
  await sellerPage.getByRole("heading", { name: "Contato exclusivo da consultora", exact: true }).waitFor();
  assert.equal(await sellerPage.getByRole("heading", { name: "Contato CRM QA", exact: true }).count(), 0);
  console.log("PASS: vendedor consulta seus contatos independentes e não acessa a carteira administrativa.");

  await mkdir(new URL("../../.tmp/crm-qa/", import.meta.url), { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, title] of [["/admin", "Visão geral"], ["/admin/contacts", "Contatos"], ["/admin/opportunities", "Relacionamento"], ["/admin/tasks", "Tarefas"], ["/admin/proposals", "Propostas"]]) {
    await page.goto(url + path);
    await page.getByRole("heading", { name: title, exact: true }).waitFor();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Horizontal overflow: ${path}`);
  }
  await page.goto(url + "/admin/contacts");
  await page.getByRole("button", { name: "Novo contato", exact: true }).click();
  await page.screenshot({ path: fileURLToPath(new URL("../../.tmp/crm-qa/contato-mobile.png", import.meta.url)), animations: "disabled" });
  assert.deepEqual(errors, []);
  console.log("PASS: telas em 390px sem transbordamento e sem erros JavaScript.");
} finally {
  try { await browser?.close(); } finally { await fixture.cleanup(); }
}
