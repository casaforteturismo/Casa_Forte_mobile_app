const { iosReleaseErrors, isIosRelease } = require('./config/iosRelease.cjs');

module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_APP_ENV === 'render-staging') {
    const raw = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
    let parsed;
    try { parsed = new URL(raw); } catch {}
    if (!parsed || parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
      throw new Error('O build Android de homologação precisa de EXPO_PUBLIC_API_BASE_URL HTTPS do Render.');
    }
    if (process.env.EXPO_PUBLIC_DEMO_MODE !== 'false') throw new Error('O build Android de homologação precisa desativar o modo de demonstração.');
  }
  if (isIosRelease(process.env)) {
    const errors = iosReleaseErrors(process.env);
    if (errors.length) throw new Error(`Configuracao iOS de producao incompleta:\n${errors.join('\n')}`);
  }
  return config;
};
