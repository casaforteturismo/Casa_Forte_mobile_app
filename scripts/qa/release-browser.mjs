import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startCrmFixture } from './local-crm-fixture.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const artifacts = resolve(root, '.tmp/release-qa');
await mkdir(artifacts, { recursive: true });
const requireWeb = createRequire(new URL('../../web/package.json', import.meta.url));
const { chromium } = process.env.CRM_PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(resolve(process.env.CRM_PLAYWRIGHT_MODULE))) : requireWeb('playwright-core');
const fixture = await startCrmFixture();
const { url, account, invitations } = fixture;
const cases = [];
const errors = [];
let browser, page, adminToken, client, trip;
const qaClient = { name: 'Marina QA', email: 'marina-qa@example.test', password: 'ClienteQa#2026!' };
const otherClient = { name: 'Bruno QA', email: 'bruno-qa@example.test', password: 'OutroClienteQa#2026!' };
const seller = { name: 'Consultora QA', email: 'consultora-qa@example.test', password: 'ConsultoraQa#2026!' };
const report = async () => writeFile(resolve(artifacts, 'browser-results.json'), JSON.stringify({ date: new Date().toISOString(), environment: 'isolated-local-api', url, cases, javascriptErrors: errors }, null, 2));
const api = async (path, token, body, method = body === undefined ? 'GET' : 'POST') => {
  const response = await fetch(url + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const payload = await response.json();
  assert(response.ok, `${path}: ${response.status} ${payload.error?.message ?? ''}`);
  return payload.data;
};
const run = async (id, title, action) => {
  const record = { id, title, status: 'running' };
  cases.push(record);
  try {
    await action(); record.status = 'passed';
    if (page) await page.screenshot({ path: resolve(artifacts, `${id}.png`), animations: 'disabled' });
    console.log(`PASS ${id}: ${title}`);
  } catch (error) {
    record.status = 'failed'; record.error = error.message;
    if (page) await page.screenshot({ path: resolve(artifacts, `${id}-failure.png`), animations: 'disabled' }).catch(() => {});
    throw error;
  } finally { await report(); }
};
const login = async (target, credentials) => {
  await target.goto(url + '/login');
  await target.getByPlaceholder('seu.email@exemplo.com').fill(credentials.email);
  await target.getByPlaceholder('Digite sua senha').fill(credentials.password);
  await target.getByRole('button', { name: 'Entrar no portal', exact: true }).click();
};
const makePdf = () => {
  const content = 'BT /F1 16 Tf 40 740 Td (Voucher QA - somente dados ficticios) Tj ET';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((object, index) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf);
};
let keep = false;
try {
  browser = await chromium.launch(process.env.CRM_BROWSER_EXECUTABLE ? { executablePath: process.env.CRM_BROWSER_EXECUTABLE, headless: true } : { channel: 'msedge', headless: true });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://photon.komoot.io/**', (route) => route.fulfill({ json: { features: [] } }));
  adminToken = (await api('/auth/login', undefined, account)).accessToken;
  await run('ADM-01', 'Login administrativo pela interface', async () => {
    await login(page, account); await page.waitForURL(/\/admin$/);
    await page.getByRole('heading', { name: 'Visão geral', exact: true }).waitFor();
  });
  await run('ADM-02', 'Cadastro de cliente e captura do convite sem envio externo', async () => {
    await page.goto(url + '/admin/clients');
    await page.getByRole('button', { name: 'Novo cliente', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Novo cliente', exact: true });
    await dialog.getByLabel('Nome completo', { exact: true }).fill(qaClient.name);
    await dialog.getByLabel('E-mail', { exact: true }).fill(qaClient.email);
    await dialog.getByRole('button', { name: 'Cadastrar e enviar convite', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    client = (await api('/users?role=CLIENT', adminToken)).users.find((user) => user.email === qaClient.email);
    assert(client?.passwordSetupRequired); assert(invitations.get(qaClient.email));
  });
  await run('ADM-03', 'Viagem criada no painel e persistida na API', async () => {
    await page.goto(url + '/admin/trips');
    await page.getByRole('button', { name: 'Nova viagem', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Nova viagem', exact: true });
    await dialog.getByLabel('Local de partida', { exact: true }).fill('Recife');
    await dialog.getByLabel('Destino final', { exact: true }).fill('Lisboa, Portugal');
    await dialog.getByLabel('Título', { exact: true }).fill('Viagem QA Lisboa');
    await dialog.getByLabel('Cliente', { exact: true }).selectOption(client.userId);
    await dialog.getByLabel('Início', { exact: true }).fill('10/03/2027');
    await dialog.getByLabel('Fim', { exact: true }).fill('20/03/2027');
    await dialog.getByLabel('Status', { exact: true }).selectOption('CONFIRMED');
    await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    trip = (await api('/trips', adminToken)).trips.find((item) => item.clientId === client.userId);
    assert.equal(trip?.title, 'Viagem QA Lisboa'); assert.equal(trip.startDate, '2027-03-10');
  });
  await run('ADM-04', 'Upload HTTP de PDF, aprovação no painel e download íntegro', async () => {
    const bytes = makePdf();
    const created = await api(`/trips/${trip.tripId}/documents/upload-url`, adminToken, { fileName: 'QA-voucher-lisboa.pdf', contentType: 'application/pdf', sizeBytes: bytes.length, documentType: 'FLIGHT' });
    const uploaded = await fetch(created.upload.url, { method: 'PUT', headers: { 'content-type': 'application/pdf' }, body: bytes });
    assert.equal(uploaded.status, 200);
    await page.reload();
    const row = page.getByRole('row').filter({ hasText: 'Lisboa, Portugal' });
    await row.getByRole('button', { name: '1 documento', exact: true }).click();
    await page.getByRole('button', { name: 'Liberar', exact: true }).click();
    await page.getByRole('button', { name: 'Arquivar', exact: true }).waitFor();
    const download = await api(`/trips/${trip.tripId}/documents/${created.document.documentId}/download-url`, adminToken, {});
    assert.deepEqual(Buffer.from(await (await fetch(download.download.url)).arrayBuffer()), bytes);
    await api(`/trips/${trip.tripId}/documents/${created.document.documentId}/extracted-details`, adminToken, { documentType: 'FLIGHT', fields: { airline: 'Companhia QA', flightNumber: 'QA123', boardingDate: '2027-03-10', boardingTime: '22:35', flightLocator: 'QA2027' } });
  });
  const second = (await api('/users', adminToken, { name: otherClient.name, email: otherClient.email, role: 'CLIENT' })).user;
  await api('/auth/activate', undefined, { email: otherClient.email, temporaryPassword: invitations.get(otherClient.email), password: otherClient.password });
  await api('/users', adminToken, { ...seller, role: 'SELLER' });
  await api('/trips', adminToken, { clientId: client.userId, title: 'Viagem QA Paris', destination: 'Paris, França', startDate: '2027-05-10', endDate: '2027-05-20', status: 'CONFIRMED' });
  await api('/trips', adminToken, { clientId: second.userId, title: 'Viagem QA Tóquio', destination: 'Tóquio, Japão', startDate: '2027-04-01', endDate: '2027-04-10', status: 'CONFIRMED' });
  await run('ADM-05', 'Cliente consulta apenas a própria viagem e não acessa CRM ou usuários', async () => {
    const token = (await api('/auth/login', undefined, otherClient)).accessToken;
    assert.deepEqual((await api('/trips', token)).trips.map((item) => item.title), ['Viagem QA Tóquio']);
    for (const path of ['/crm', '/users?role=CLIENT']) assert.equal((await fetch(url + path, { headers: { authorization: `Bearer ${token}` } })).status, 403);
    const viewer = await browser.newPage();
    await login(viewer, otherClient); await viewer.waitForURL(/\/client$/);
    await viewer.getByRole('heading', { name: 'Tóquio, Japão', exact: true }).waitFor();
    assert.equal(await viewer.getByRole('heading', { name: 'Lisboa, Portugal', exact: true }).count(), 0);
    await viewer.screenshot({ path: resolve(artifacts, 'client-web.png'), animations: 'disabled' }); await viewer.close();
  });
  assert.deepEqual(errors, []);
  const session = { kind: 'casa-forte-isolated-qa', url, port: Number(new URL(url).port), admin: account, client: { ...qaClient, userId: client.userId, temporaryPassword: invitations.get(qaClient.email) }, otherClient: { ...otherClient, userId: second.userId }, seller, tripId: trip.tripId };
  await writeFile(resolve(artifacts, 'session.json'), JSON.stringify(session, null, 2), { mode: 0o600 });
  await browser.close(); browser = undefined;
  keep = process.argv.includes('--keep-session');
  console.log(`QA_READY ${url} (somente dados ficticios). Sessao local em .tmp/release-qa/session.json.`);
  if (keep) {
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void fixture.cleanup().finally(() => process.exit()); });
  }
} catch (error) {
  console.error(error.stack); process.exitCode = 1;
} finally {
  await browser?.close();
  if (!keep) await fixture.cleanup();
}
