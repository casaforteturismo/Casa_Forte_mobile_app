import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const artifacts = resolve(root, '.tmp/release-qa');
const session = JSON.parse(readFileSync(resolve(artifacts, 'session.json'), 'utf8'));
assert.equal(session.kind, 'casa-forte-isolated-qa');
const adbPath = process.env.MOBILE_ADB_PATH || resolve(root, '.tmp/android-tools/sdk/platform-tools/adb.exe');
const serial = process.env.MOBILE_DEVICE || 'emulator-5554';
const activeClientSmoke = process.argv.includes('--active-client-smoke');
const apkResume = process.argv.includes('--apk-documents-resume');
const apkDocuments = process.argv.includes('--apk-documents') || apkResume;
const cases = [];
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const adb = (...args) => {
  try { return execFileSync(adbPath, ['-s', serial, ...args], { encoding: 'utf8', timeout: 20000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
  catch { throw new Error('ADB falhou; confira dispositivo, depuracao USB e conexao com o Metro.'); }
};
const decode = (value) => value.replaceAll('&quot;', '"').replaceAll('&apos;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
let xml = '';
let nodes = [];
const snapshot = async () => {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      adb('shell', 'uiautomator', 'dump', '--compressed', '/sdcard/casa-forte-release-qa.xml');
      xml = adb('shell', 'cat', '/sdcard/casa-forte-release-qa.xml');
      nodes = [...xml.matchAll(/<node\b([^>]+)>?/g)].map((match) => Object.fromEntries([...match[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((item) => [item[1], decode(item[2])])));
      return;
    } catch (error) { if (attempt === 3) throw error; await pause(700); }
  }
};
const find = (label, className) => nodes.find((node) => (!className || node.class === className) && [node['content-desc'], node.text].some((value) => value?.toLocaleLowerCase('pt-BR') === label.toLocaleLowerCase('pt-BR')) && node.bounds !== '[0,0][0,0]');
const contains = (value) => nodes.some((node) => [node['content-desc'], node.text].some((text) => text?.toLocaleLowerCase('pt-BR').includes(value.toLocaleLowerCase('pt-BR'))));
const waitFor = async (label, attempts = 20) => {
  for (let index = 0; index < attempts; index++) { await snapshot(); if (find(label) || contains(label)) return; await pause(650); }
  throw new Error('Nao apareceu na tela: ' + label);
};
const tap = async (label, className) => {
  await snapshot(); const node = find(label, className);
  assert(node, 'Controle nao encontrado: ' + label);
  assert.notEqual(node.enabled, 'false', 'Controle desabilitado: ' + label);
  const [left, top, right, bottom] = node.bounds.match(/\d+/g).map(Number);
  adb('shell', 'input', 'tap', String(Math.round((left + right) / 2)), String(Math.round((top + bottom) / 2)));
  await pause(450);
};
const fill = async (label, value) => {
  await tap(label, 'android.widget.EditText');
  adb('shell', 'input', 'keycombination', '113', '29'); // CTRL+A
  adb('shell', 'input', 'text', value.replaceAll(' ', '%s'));
  adb('shell', 'input', 'keyevent', '4'); // hide keyboard
  await pause(300);
};
const capture = async (id) => {
  await snapshot(); writeFileSync(resolve(artifacts, `${id}.xml`), xml);
  adb('shell', 'screencap', '-p', '/sdcard/casa-forte-release-qa.png');
  adb('pull', '/sdcard/casa-forte-release-qa.png', resolve(artifacts, `${id}.png`));
};
const report = () => {
  const suffix = serial.replace(/[^a-z0-9]/gi, '_');
  const name = activeClientSmoke ? `android-apk-${suffix}.json` : apkResume ? `android-apk-resume-${suffix}.json` : apkDocuments ? `android-apk-documents-${suffix}.json` : 'android-results.json';
  writeFileSync(resolve(artifacts, name), JSON.stringify({ date: new Date().toISOString(), environment: 'Android + isolated local HTTP API', serial, cases }, null, 2));
};
const run = async (id, title, action) => {
  const item = { id, title, status: 'running' }; cases.push(item); report();
  try { await action(); item.status = 'passed'; await capture(id); console.log(`PASS ${id}: ${title}`); }
  catch (error) { item.status = 'failed'; item.error = error.message; await capture(`${id}-failure`).catch(() => {}); throw error; }
  finally { report(); }
};
const signIn = async (account) => { await fill('E-mail', account.email); await fill('Senha', account.password); await tap('Entrar'); };

try {
  assert(adb('devices').includes(`${serial}\tdevice`), 'Dispositivo ADB nao encontrado: ' + serial);
  if (apkDocuments) {
    if (!apkResume) {
    await run('APK-03', 'Troca de cliente encerra a sessao anterior no APK', async () => {
      await tap('Perfil');
      await tap('Sair da conta');
      await tap('Sair');
      await waitFor('Primeiro acesso');
      await signIn(session.client);
      await waitFor('Olá, Marina', 30);
      assert(!contains('Tóquio'));
    });
    }
    await run('APK-04', 'PDF do painel abre no visualizador pelo APK instalado', async () => {
      await tap('Documentos');
      await tap('Trocar viagem');
      await tap('Selecionar Lisboa, Portugal');
      await waitFor('Abrir documento QA-voucher-lisboa.pdf');
      await tap('Abrir documento QA-voucher-lisboa.pdf');
      for (let attempt = 0; attempt < 25; attempt++) {
        await snapshot();
        if (contains('Welcome to Chrome')) await tap('Use without an account');
        else if (contains('Chrome notifications make things easier')) await tap('No thanks');
        else if (contains('Download file again?')) await tap(find('Download again') ? 'Download again' : 'Download');
        else if (contains('Open PDF with Drive PDF Viewer?')) await tap('Open');
        else if (contains('QA-voucher-lisboa')) return;
        await pause(650);
      }
      throw new Error('PDF nao abriu no visualizador Android.');
    });
    await run('APK-05', 'Sessao de cliente persiste apos reiniciar o APK', async () => {
      adb('shell', 'am', 'force-stop', 'br.com.casaforteturismo.travel');
      adb('shell', 'am', 'start', '-n', 'br.com.casaforteturismo.travel/.MainActivity');
      await waitFor('Olá, Marina', 30);
      assert(!contains('Olá, Bruno'));
    });
    console.log('QA de documentos e sessao do APK concluido.');
  } else {
  await snapshot();
  if (find('Voltar para entrar')) await tap('Voltar para entrar');
  await waitFor('Primeiro acesso');
  if (activeClientSmoke) {
    await run('APK-01', 'Cliente ativo entra no APK Android usando a API local', async () => {
      await signIn(session.otherClient);
      await waitFor('Olá, Bruno', 30);
    });
    await run('APK-02', 'Cliente ve apenas a propria viagem no APK Android', async () => {
      await tap('Viagens');
      await waitFor('Tóquio, Japão');
      assert(!contains('Lisboa') && !contains('Paris'));
    });
    console.log('QA do APK Android concluido com API local isolada.');
  } else {
  await run('AND-01', 'Administrador recusado no app de clientes', async () => {
    await signIn(session.admin);
    await waitFor('O aplicativo é exclusivo para clientes. Administradores e vendedores devem usar o painel web.');
    assert(!contains('Olá, Marina'));
  });
  await run('AND-02', 'Vendedor recusado no app de clientes', async () => {
    await signIn(session.seller);
    await waitFor('O aplicativo é exclusivo para clientes. Administradores e vendedores devem usar o painel web.');
  });
  await run('AND-03', 'Primeiro acesso de cliente convidado pelo painel', async () => {
    await tap('Primeiro acesso');
    await waitFor('Ativar e entrar');
    await fill('E-mail', session.client.email);
    await fill('Senha temporária', session.client.temporaryPassword);
    await fill('Nova senha', session.client.password);
    await fill('Confirmar nova senha', session.client.password);
    await tap('Ativar e entrar');
    await waitFor('Olá, Marina', 30);
  });
  await run('AND-04', 'Viagens do cliente sincronizadas; viagem de outro cliente ausente', async () => {
    await tap('Trocar viagem');
    await waitFor('Selecionar Paris, França');
    assert(contains('Selecionar Lisboa, Portugal'));
    assert(!contains('Tóquio'));
    await tap('Selecionar Lisboa, Portugal');
  });
  await run('AND-05', 'PDF liberado no painel aparece somente na viagem correta', async () => {
    await tap('Documentos');
    await waitFor('Abrir documento QA-voucher-lisboa.pdf');
    await tap('Trocar viagem');
    await tap('Selecionar Paris, França');
    await waitFor('Nenhum documento disponível');
    assert(!contains('QA-voucher-lisboa.pdf'));
  });
  console.log('QA Android concluido com API local isolada.');
  }
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
