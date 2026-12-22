const { iosReleaseErrors } = require('../config/iosRelease.cjs');

// Load .env files the same way as Expo. EAS variables take precedence.
process.env.NODE_ENV ??= 'production';
require('@expo/env').load(process.cwd());
const errors = iosReleaseErrors(process.env);
if (errors.length) {
  console.error('Pendencias para o build iOS de producao:');
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log('Configuracao publica iOS validada. Confirme a API, a politica publicada e as credenciais Apple antes do build.');
}
