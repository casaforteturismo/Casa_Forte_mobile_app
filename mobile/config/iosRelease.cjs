const privateHost = (hostname) => {
  const host = hostname.toLowerCase();
  return host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') ||
    host.endsWith('.internal') || host === '[::1]' || /^\[(?:f[cd]|fe80:)/.test(host) ||
    /^(?:0|10|127)\./.test(host) || /^169\.254\./.test(host) || /^192\.168\./.test(host) ||
    /^172\.(?:1[6-9]|2\d|3[01])\./.test(host);
};

const publicHttpsUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash &&
      !privateHost(url.hostname) && url.hostname.includes('.') &&
      !/(?:^|\.)(?:example\.(?:com|org|net)|test|invalid|example)$/.test(url.hostname);
  } catch { return false; }
};

const iosReleaseErrors = (environment) => {
  const errors = [];
  if (!publicHttpsUrl(environment.EXPO_PUBLIC_API_BASE_URL)) {
    errors.push('EXPO_PUBLIC_API_BASE_URL precisa ser a URL HTTPS publica da API, sem credenciais, query ou fragmento.');
  }
  if (environment.EXPO_PUBLIC_DEMO_MODE === 'true') {
    errors.push('EXPO_PUBLIC_DEMO_MODE deve ser false no build de loja.');
  }
  const provider = environment.EXPO_PUBLIC_AUTH_PROVIDER ?? 'local';
  if (!['local', 'cognito'].includes(provider)) {
    errors.push('EXPO_PUBLIC_AUTH_PROVIDER precisa ser local ou cognito.');
  }
  if (provider === 'cognito' && (!environment.EXPO_PUBLIC_COGNITO_USER_POOL_ID?.trim() || !environment.EXPO_PUBLIC_COGNITO_USER_POOL_CLIENT_ID?.trim())) {
    errors.push('Configure os identificadores publicos do Cognito para usar esse provedor.');
  }
  if (!publicHttpsUrl(environment.EXPO_PUBLIC_PRIVACY_POLICY_URL)) {
    errors.push('EXPO_PUBLIC_PRIVACY_POLICY_URL precisa apontar para a politica de privacidade publicada em HTTPS.');
  }
  return errors;
};

const isIosRelease = (environment) => environment.EAS_BUILD_PROFILE === 'production-ios' ||
  environment.EXPO_PUBLIC_APP_ENV === 'production-ios';

module.exports = { iosReleaseErrors, isIosRelease };
