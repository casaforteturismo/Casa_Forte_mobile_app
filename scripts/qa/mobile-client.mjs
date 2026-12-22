import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const adbPath = process.env.MOBILE_ADB_PATH || resolve(root, ".tmp/android-tools/sdk/platform-tools/adb.exe");
const serial = process.env.MOBILE_DEVICE || "emulator-5554";
const artifacts = resolve(root, ".tmp/android-tools/client-qa");
mkdirSync(artifacts, { recursive: true });
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const adb = (...args) => execFileSync(adbPath, ["-s", serial, ...args], { encoding: "utf8", timeout: 15000, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }).trim();
const decode = (value) => value.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
let xml = "";
let nodes = [];
async function dump() {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      adb("shell", "uiautomator", "dump", "--compressed", "/sdcard/casa-forte-qa.xml");
      xml = adb("shell", "cat", "/sdcard/casa-forte-qa.xml");
      nodes = [...xml.matchAll(/<node\b([^>]+)>?/g)].map((match) => Object.fromEntries([...match[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((entry) => [entry[1], decode(entry[2])])));
      return xml;
    } catch (failure) { if (attempt === 3) throw failure; await pause(600); }
  }
}
const find = (label) => {
  const labels = (Array.isArray(label) ? label : [label]).map((value) => value.toLocaleLowerCase("pt-BR"));
  return nodes.find((node) => [node["content-desc"], node.text].some((value) => value && labels.includes(value.toLocaleLowerCase("pt-BR"))) && node.bounds !== "[0,0][0,0]");
};
async function waitFor(label, attempts = 10) {
  for (let attempt = 0; attempt < attempts; attempt++) { await dump(); if (find(label)) return; await pause(600); }
  throw new Error("Tela não encontrada: " + label);
}
async function tap(label, scroll = false) {
  for (let attempt = 0; attempt < (scroll ? 6 : 2); attempt++) {
    await dump();
    const node = find(label);
    if (node) {
      assert.notEqual(node.enabled, "false", "Controle desabilitado: " + label);
      const bounds = node.bounds.match(/\d+/g).map(Number);
      adb("shell", "input", "tap", String(Math.round((bounds[0] + bounds[2]) / 2)), String(Math.round((bounds[1] + bounds[3]) / 2)));
      await pause(350);
      return;
    }
    if (scroll) adb("shell", "input", "swipe", "540", "1830", "540", "800", "300");
  }
  throw new Error("Controle não encontrado: " + label);
}
async function capture(name) {
  await dump();
  writeFileSync(resolve(artifacts, name + ".xml"), xml);
  adb("shell", "screencap", "-p", "/sdcard/casa-forte-qa.png");
  adb("pull", "/sdcard/casa-forte-qa.png", resolve(artifacts, name + ".png"));
  process.stdout.write("OK · " + name + "\n");
}

try {
  if (process.env.MOBILE_QA_SECTION === "account") {
    await dump();
    if (find("Sair")) await tap("Continuar no app");
    await tap("Início");
  }
  await waitFor("Olá, Marina", 18);
  assert(nodes.some((node) => (node.text || node["content-desc"] || "").includes("Demonstração · Dados fictícios")), "O roteiro só pode executar na demonstração, sem dados reais.");
  if (!process.env.MOBILE_QA_SECTION) {
    // Restart only after verifying the demo, so one-time surveys and checklist
    // fixtures start from the same state on subsequent full runs.
    adb("shell", "am", "force-stop", "host.exp.exponent");
    await pause(1500);
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", "exp://10.0.2.2:8081", "host.exp.exponent");
    await pause(1500);
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", "exp://10.0.2.2:8081", "host.exp.exponent");
    await waitFor("Olá, Marina", 18);
  }
  if (!["services", "account"].includes(process.env.MOBILE_QA_SECTION)) {
  await capture("01-inicio");
  await tap("Trocar viagem");
  await waitFor("Escolha sua viagem");
  await capture("02-selecao");
  await tap("Selecionar Paris, França");
  await waitFor("Ver detalhes da viagem para Paris, França");
  await tap("Documentos");
  await waitFor("Nenhum documento disponível");
  assert(!xml.includes("TESTE-voucher-hotel.pdf"), "Um PDF de Lisboa vazou para Paris.");
  await capture("03-documentos-paris");
  await tap("Trocar viagem");
  await tap("Selecionar Lisboa, Portugal");
  await waitFor("Abrir documento TESTE-voucher-hotel.pdf");
  await tap("Buscar documento");
  adb("shell", "input", "text", "hotel");
  adb("shell", "input", "keyevent", "4");
  await dump();
  assert(find("Abrir documento TESTE-voucher-hotel.pdf"));
  assert(!find("Abrir documento TESTE-bilhete-aereo.pdf"));
  await capture("04-busca-documentos");
  await tap("Limpar busca");
  await tap("Abrir documento TESTE-voucher-hotel.pdf");
  await pause(1200);
  await capture("05-abrir-pdf");
  adb("shell", "input", "keyevent", "4");
  await tap("Viagens");
  await tap("Histórico · 1");
  await tap("Abrir viagem Paris, França");
  await tap("Preparativos");
  await tap("Nota 8", true);
  await tap("Enviar avaliação", true);
  await waitFor("Obrigado pela sua avaliação!");
  await capture("06-avaliacao");
  await tap("Voltar à tela anterior");
  await waitFor("Histórico · 1");
  assert(!find("Abrir viagem Lisboa, Portugal"), "O filtro de histórico foi perdido ao voltar.");
  await capture("07-historico-preservado");
  await tap("Atuais e próximas · 2");
  await tap("Abrir viagem Lisboa, Portugal");
  await tap("Preparativos");
  await tap("Organizar bagagem", true);
  await waitFor("2 de 5 concluídos");
  await capture("08-checklist");
  await tap(["Salvar viagem e PDFs", "Atualizar cópia da viagem"], true);
  await waitFor("Atualizar cópia da viagem");
  await capture("09-offline");
  await tap("Abrir atendimento");
  await waitFor("Atendimento");
  await capture("10-atendimento");
  await tap("Voltar à tela anterior");
  await waitFor("Preparativos");
  await tap("Perfil");
  await waitFor("Sair da conta");
  await capture("11-perfil");
  await tap("Sair da conta");
  await tap("Sair");
  await waitFor("Entrar na demonstração");
  await capture("12-login");
  await tap("Entrar na demonstração");
  await waitFor("Olá, Marina");
  await capture("13-inicio-final");
  }
  if (process.env.MOBILE_QA_SECTION === "account") {
    await tap("Perfil");
    await tap("Sair da conta");
    await tap("Sair");
    await waitFor("Entrar na demonstração");
    await capture("12-login");
    await tap("Entrar na demonstração");
    await waitFor("Olá, Marina");
    await capture("13-inicio-final");
  }
  if (!["core", "account"].includes(process.env.MOBILE_QA_SECTION)) {
    for (const [button, title, reference, image] of [
      ["Aéreo da viagem", "Voo de demonstração Fortaleza → Lisboa", "TESTE01", "14-aereo"],
      ["Hotel da viagem", "Hotel de demonstração Lisboa", "TEST-HOTEL-01", "15-hotel"],
      ["Transfer da viagem", "Transfer aeroporto → hotel", "TEST-TRANSFER-01", "16-transfer"],
      ["Seguro da viagem", "Seguro de demonstração Europa", "TEST-SEGURO-01", "17-seguro"]
    ]) {
      await tap(button, true);
      await waitFor(title);
      assert(xml.includes(reference), "Localizador não encontrado para " + title);
      await capture(image);
      await tap("Voltar à tela anterior");
      await waitFor("Olá, Marina");
    }
    await tap("Roteiro da viagem", true);
    await waitFor("Descobrindo Lisboa");
    await capture("18-roteiro");
    await tap("Voltar à tela anterior");
    const originalFont = adb("shell", "settings", "get", "system", "font_scale") || "1.0";
    try {
      adb("shell", "settings", "put", "system", "font_scale", "1.3");
      await waitFor("Olá, Marina");
      await capture("19-fonte-ampliada");
      await tap("Trocar viagem");
      await waitFor("Escolha sua viagem");
      await capture("20-selecao-fonte-ampliada");
      adb("shell", "input", "keyevent", "4");
    } finally {
      adb("shell", "settings", "put", "system", "font_scale", originalFont === "null" ? "1.0" : originalFont);
    }
    await waitFor("Olá, Marina");
    await capture("21-inicio-final");
  }
  process.stdout.write("Fluxo do cliente concluído no Android.\n");
} catch (failure) {
  try { await capture("failure"); } catch { /* Keep the original error. */ }
  process.stderr.write(String(failure.stack || failure) + "\n");
  process.exitCode = 1;
}
