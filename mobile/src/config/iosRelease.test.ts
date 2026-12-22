import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { iosReleaseErrors, isIosRelease } = require('../../config/iosRelease.cjs') as {
  iosReleaseErrors: (environment: Record<string, string | undefined>) => string[];
  isIosRelease: (environment: Record<string, string | undefined>) => boolean;
};
const valid = {
  EXPO_PUBLIC_API_BASE_URL: 'https://api.casaforteturismo.com.br',
  EXPO_PUBLIC_PRIVACY_POLICY_URL: 'https://casaforteturismo.com.br/privacidade',
  EXPO_PUBLIC_AUTH_PROVIDER: 'local',
  EXPO_PUBLIC_DEMO_MODE: 'false'
};

describe('iOS store configuration', () => {
  it('accepts a public API and privacy policy for the Node/Neon authentication provider', () => {
    expect(iosReleaseErrors(valid)).toEqual([]);
  });

  it.each([
    undefined, '', 'http://api.casaforteturismo.com.br', 'https://localhost',
    'https://127.0.0.1:3333', 'https://10.0.2.2:3333', 'https://192.168.1.10',
    'https://172.16.0.2', 'https://[::1]', 'https://api.local', 'https://api.example.com',
    'https://api.invalid', 'postgresql://role:secret@db.neon.tech/neondb',
    'https://role:secret@api.casaforteturismo.com.br',
    'https://api.casaforteturismo.com.br?secret=123', 'https://api.casaforteturismo.com.br#api'
  ])('prevents shipping an unreachable, placeholder or credential-bearing API: %s', (api) => {
    const errors = iosReleaseErrors({ ...valid, EXPO_PUBLIC_API_BASE_URL: api });
    expect(errors.some((error) => error.includes('EXPO_PUBLIC_API_BASE_URL'))).toBe(true);
    expect(errors.join(' ')).not.toContain('secret');
  });

  it('rejects demo mode and missing privacy information while reporting both problems', () => {
    const errors = iosReleaseErrors({ ...valid, EXPO_PUBLIC_DEMO_MODE: 'true', EXPO_PUBLIC_PRIVACY_POLICY_URL: '' });
    expect(errors).toHaveLength(2);
  });

  it('requires Cognito configuration only when that provider is selected', () => {
    expect(iosReleaseErrors({ ...valid, EXPO_PUBLIC_AUTH_PROVIDER: 'cognito' })).toHaveLength(1);
    expect(iosReleaseErrors({ ...valid, EXPO_PUBLIC_AUTH_PROVIDER: 'unknown' })).toHaveLength(1);
  });

  it('validates store builds and iOS production updates while allowing local and demo simulator work', () => {
    expect(isIosRelease({ EAS_BUILD_PROFILE: 'production-ios' })).toBe(true);
    expect(isIosRelease({ EXPO_PUBLIC_APP_ENV: 'production-ios' })).toBe(true);
    expect(isIosRelease({ EAS_BUILD_PROFILE: 'client-tests' })).toBe(false);
    expect(isIosRelease({ EAS_BUILD_PROFILE: 'production-apk' })).toBe(false);
    expect(isIosRelease({})).toBe(false);
  });

  it('enforces the check through Expo dynamic config and keeps identifiers and native settings', () => {
    const configure = require('../../app.config.js');
    const base = require('../../app.json').expo;
    const previous = process.env.EAS_BUILD_PROFILE;
    const publicEnv = Object.fromEntries(Object.keys(valid).map((key) => [key, process.env[key]]));
    try {
      process.env.EAS_BUILD_PROFILE = 'production-ios';
      for (const key of Object.keys(valid)) delete process.env[key];
      expect(() => configure({ config: base })).toThrow('EXPO_PUBLIC_API_BASE_URL');
      Object.assign(process.env, valid);
      expect(configure({ config: base })).toMatchObject({ ios: { bundleIdentifier: 'br.com.casaforteturismo.travel', buildNumber: '1' } });
    } finally {
      if (previous === undefined) delete process.env.EAS_BUILD_PROFILE;
      else process.env.EAS_BUILD_PROFILE = previous;
      for (const [key, value] of Object.entries(publicEnv)) {
        if (value === undefined) delete process.env[key]; else process.env[key] = value;
      }
    }
  });
});
