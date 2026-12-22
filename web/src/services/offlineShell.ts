export const prepareOfflineShell = async () => {
  if (!("serviceWorker" in navigator)) throw new Error("Este navegador não oferece suporte à consulta offline. Use o aplicativo para salvar sua viagem.");
  await navigator.serviceWorker.register("/offline-worker.js");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let channel: MessageChannel | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Não foi possível preparar o portal offline. Tente novamente com conexão.")), 15000); });
  try {
  const registration = await Promise.race([navigator.serviceWorker.ready, timeout]);
  if (!registration.active) throw new Error("A preparação offline ainda não foi concluída.");
  const urls = [...Array.from(document.querySelectorAll<HTMLScriptElement>("script[src]")).map((script) => script.src), ...Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).map((link) => link.href), ...performance.getEntriesByType("resource").map((entry) => entry.name)];
  await Promise.race([new Promise<void>((resolve, reject) => {
    channel = new MessageChannel();
    channel.port1.onmessage = (event) => { if (event.data.success) resolve(); else reject(new Error("Não foi possível salvar os arquivos do portal para uso offline.")); };
    registration.active!.postMessage({ type: "CACHE_SHELL", urls }, [channel.port2]);
  }), timeout]);
  } finally { clearTimeout(timer); channel?.port1.close(); }
};
