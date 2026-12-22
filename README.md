# Casa Forte Travel Platform

Plataforma da Casa Forte Turismo para gerenciamento de pacotes de viagem, com aplicativo mobile para clientes, painel web para operacao e um backend local que pode rodar 24x7 em uma maquina da empresa.

O objetivo do projeto e centralizar a experiencia do passageiro e da equipe comercial: viagens, dados de embarque, hospedagem, documentos PDF, roteiros e acompanhamento operacional ficam acessiveis em um unico ambiente.

## Visao geral

Este repositorio contem quatro partes principais:

- `mobile`: aplicativo React Native/Expo para clientes acessarem suas viagens, documentos, dados de voo, hotel e roteiros.
- `web`: painel React/Vite usado por administradores, vendedores e clientes no navegador.
- `backend/itinerary-service`: API Node.js/TypeScript com servidor local, autenticacao, usuarios, viagens e documentos.
- `infra`: alternativa serverless em AWS CDK com Cognito, DynamoDB, S3, API Gateway e Lambdas.

Hoje o caminho principal de uso e a pilha Node: um servidor serve a API e entrega o web depois do build. Com `DATABASE_URL`, dados e PDFs ficam no PostgreSQL do Neon; sem essa variavel, permanecem os arquivos locais. Consulte a [configuracao do Neon](docs/neon.md) para conectar o banco e importar dados existentes. A pasta `infra` permanece como alternativa AWS.

Para uma implantacao temporaria de homologacao com o Neon, use o blueprint [`render.yaml`](render.yaml) e siga o [guia do Render](docs/render-staging.md). O perfil Android EAS `render-staging` exige a URL HTTPS publica da API em `EXPO_PUBLIC_API_BASE_URL` no ambiente `preview` do projeto Expo.

## Perfis de acesso

- `ADMIN`: gerencia usuarios, vendedores, clientes, viagens e configuracoes gerais.
- `SELLER`: acompanha a propria carteira de clientes, cadastra viagens e anexa documentos.
- `CLIENT`: acessa suas viagens, documentos, informacoes de voo/hotel e roteiros.

Consulte a [matriz de papéis e permissões](docs/roles-and-permissions.md) para o escopo detalhado de cada perfil.

## Funcionalidades

- Login local para desenvolvimento e operacao interna.
- Listagem e cadastro de viagens por cliente, vendedor ou admin.
- Dados de embarque, voo, hotel, destino e periodo da viagem.
- Upload, download e exclusao de documentos PDF vinculados a viagens.
- Painel web com areas de cliente e administracao.
- App mobile com experiencia focada no passageiro.
- Base AWS/CDK preparada para Cognito, DynamoDB, S3 e API Gateway.
- CI no GitHub Actions com typecheck, testes, build e synth da infra.

## Arquitetura local

Quando a pilha local esta ativa:

```text
mobile/web
   |
   v
API local em http://localhost:3333
   |
   +-- backend/local-data/db.json
   +-- backend/local-data/uploads
   +-- web/dist
```

O servidor Node substitui, no ambiente atual, servicos como Cognito, DynamoDB e S3. O primeiro administrador precisa ser criado pelo bootstrap protegido abaixo. O diagrama mostra o modo JSON; com `DATABASE_URL`, sessoes, viagens, CRM, demais modulos e PDFs ficam no Neon, mantendo as mesmas rotas de API.

## Requisitos

- Node.js 22.12 ou superior.
- npm.
- Windows com PowerShell para os scripts locais.
- Android Studio/SDK ou EAS Build apenas se for gerar/rodar APK.
- AWS CLI e credenciais AWS apenas para usar a pasta `infra`.

## Instalacao

Instale as dependencias dos pacotes que serao usados:

```powershell
cd backend\itinerary-service
npm.cmd ci

cd ..\..\web
npm.cmd ci

cd ..\mobile
npm.cmd ci

cd ..\infra
npm.cmd ci

cd ..\web
npm.cmd ci
```

## Rodando o servidor local

Na primeira inicializacao, configure um administrador com senha forte. O servidor nao cria mais contas nem viagens de demonstracao com credenciais conhecidas:

```powershell
$env:LOCAL_BOOTSTRAP_ADMIN_EMAIL = Read-Host "E-mail do administrador inicial"
$securePassword = Read-Host "Senha forte do administrador" -AsSecureString
$env:LOCAL_BOOTSTRAP_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new("", $securePassword).Password
```

Entao inicie a pilha na raiz do projeto:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-local-stack.ps1
```

Depois que a conta for criada no banco local, remova as variaveis da sessao do PowerShell:

```powershell
Remove-Item Env:LOCAL_BOOTSTRAP_ADMIN_EMAIL
Remove-Item Env:LOCAL_BOOTSTRAP_ADMIN_PASSWORD
Remove-Variable securePassword
```

Em bancos existentes, as contas de demonstracao antigas sao desativadas sem remover viagens ou documentos. Se essa for a unica conta administrativa, defina as variaveis de bootstrap antes de iniciar para criar ou recuperar um administrador.

Para exigir aprovacao administrativa de documentos antes de libera-los ao cliente, defina antes de iniciar:

```powershell
$env:LOCAL_REQUIRE_DOCUMENT_REVIEW = "true"
```

Sem essa opcao, vendedores podem liberar documentos das viagens atribuidas a eles; somente administradores podem arquivar documentos.

Ou abra:

```text
scripts/start-local-stack.cmd
```

O script faz o build do web, faz o build da API local e inicia o servidor na porta `3333`. Por seguranca, no modo local a API aceita conexoes somente de `127.0.0.1`. Apenas o modo explicito `APP_HOSTING_MODE=render` liga na interface exigida pela plataforma hospedada.

Depois acesse:

```text
http://127.0.0.1:3333
```

Health check:

```text
http://127.0.0.1:3333/health
```

Para acessar pelo celular ou por outros computadores, mantenha a API em `127.0.0.1` e configure um proxy reverso TLS no servidor. Defina `LOCAL_PUBLIC_BASE_URL` com a URL HTTPS publica do proxy e use essa mesma URL em `EXPO_PUBLIC_API_BASE_URL` ao iniciar o Expo. O proxy deve substituir o header `X-Real-IP` com o IP do cliente. Configure também `LOCAL_CORS_ORIGINS` com a origem HTTPS do painel web se ele for servido por outra origem.

## Usuarios iniciais

Novos clientes recebem um e-mail para definir a própria senha. O administrador informa apenas nome e e-mail. Configure o SMTP e a URL pública conforme [ativação de clientes](docs/client-activation.md).

Nao existem credenciais iniciais embutidas. Crie o primeiro administrador pelo bootstrap descrito em “Rodando o servidor local”.

## Iniciar junto com o Windows

Para registrar uma tarefa agendada que inicia a pilha local no login do Windows:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install-local-stack-task.ps1
Start-ScheduledTask -TaskName CasaForteLocalStack
```

Use esse modo na maquina que ficara ligada como servidor local 24x7.

## Aplicativo mobile

O app mobile fica em `mobile` e usa React Native, Expo e TypeScript.

Para iOS a partir do Windows, veja [build e testes iOS](mobile/IOS_TESTING.md).
O guia cobre verificacao local, simulador pelo navegador sem Mac/iPhone e
preparacao para TestFlight. O [roteiro de QA iOS](docs/qa/ios-test-plan.md)
separa os testes de logica da validacao nativa.

Comandos principais:

```powershell
cd mobile
npm.cmd run typecheck
npm.cmd test
npm.cmd run start
```

Para celulares fisicos, use a URL HTTPS do proxy reverso configurado no servidor. Defina a variavel antes de iniciar o Expo:

```powershell
$env:EXPO_PUBLIC_API_BASE_URL = "https://portal.seudominio.com"
npm.cmd run start
```

Para emulador Android em desenvolvimento isolado, `10.0.2.2` aponta para o loopback do computador host. Configure essa URL somente no emulador; celulares fisicos e acessos por outros computadores devem usar o proxy TLS:

```powershell
$env:EXPO_PUBLIC_API_BASE_URL = "http://10.0.2.2:3333"
npm.cmd run start
```

Para gerar APK via EAS:

```powershell
cd mobile
npm.cmd run updates:configure
npm.cmd run build:android:apk
```

Atualizacoes OTA de JS/assets podem ser publicadas com:

```powershell
npm.cmd run update:production -- --message "Resumo da versao"
```

Mudancas nativas exigem novo APK.

## Painel web

O painel web fica em `web` e usa React, Vite, Tailwind e TypeScript.

Na pilha local, o painel inclui **Relacionamento** e **Tarefas**: contatos sem conta no app, funil de oportunidades, responsáveis, próximas ações e histórico. Consulte o [guia do CRM comercial](docs/crm-comercial.md).

Durante o uso da pilha local, o web e servido por `http://127.0.0.1:3333` depois do build. Para desenvolvimento isolado:

```powershell
cd web
npm.cmd run dev
```

Build de producao:

```powershell
cd web
npm.cmd run build
```

## Backend local

O backend fica em `backend/itinerary-service`.

Comandos principais:

```powershell
cd backend\itinerary-service
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

Principais rotas locais:

```http
POST /auth/login
POST /auth/logout
POST /users
GET /trips
POST /trips
GET /trips/{tripId}/documents
POST /trips/{tripId}/documents/upload-url
POST /trips/{tripId}/documents/{documentId}/download-url
POST /trips/{tripId}/documents/{documentId}/status
DELETE /trips/{tripId}/documents/{documentId}
POST /uploads/{uploadId}  # multipart/form-data com campo file
GET /downloads/{downloadId}
GET /health
```

No modo JSON (sem `DATABASE_URL`), os dados locais ficam em:

- `backend/local-data/db.json`
- `backend/local-data/uploads`

Esses arquivos nao devem ser versionados. Para reiniciar a base local, pare o servidor e remova `backend/local-data`.

## Infra AWS

A pasta `infra` contem a versao AWS/CDK da plataforma, preparada para:

- Amazon Cognito com grupos `CLIENT`, `SELLER` e `ADMIN`.
- DynamoDB single-table.
- S3 privado para documentos.
- S3 privado para web/admin.
- API Gateway HTTP API.
- Lambdas para usuarios, viagens, documentos, voos e roteiros.
- Secrets Manager para chaves de integracoes externas.

Comandos principais:

```powershell
cd infra
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run synth
```

Deploy de desenvolvimento:

```powershell
npx cdk bootstrap
npx cdk deploy -c stage=dev
```

Deploy de producao exige `allowedOrigins` sem wildcard:

```powershell
npx cdk deploy -c stage=prod -c allowedOrigins='["https://admin.seudominio.com"]'
```

Mais detalhes estao em `infra/README.md` e `docs/BLUEPRINT.md`.

## Validacao

Comandos usados para validar o projeto:

```powershell
cd mobile
npm.cmd test
npm.cmd run typecheck

cd ..\web
npm.cmd run build

cd ..\backend\itinerary-service
npm.cmd test
npm.cmd run typecheck
npm.cmd run build

cd ..\..\infra
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
npm.cmd run synth
```

O workflow `.github/workflows/ci.yml` executa validacoes equivalentes no GitHub Actions quando ha push na branch `main` ou pull request.

## Estrutura do repositorio

```text
.
|-- backend/
|   `-- itinerary-service/   API local e Lambdas TypeScript
|-- docs/                    Blueprint tecnico e notas de integracao
|-- infra/                   AWS CDK
|-- mobile/                  App React Native/Expo
|-- scripts/                 Scripts Windows da pilha local
|-- web/                     Painel React/Vite
`-- .github/workflows/       CI do GitHub Actions
```

## Observacoes de seguranca

- Nao commitar `.env`, tokens, chaves AWS, certificados ou dados reais de clientes.
- A senha de bootstrap e informada pelo operador e nunca deve ser reutilizada ou registrada no README.
- PDFs e banco local ficam fora do Git em `backend/local-data`.
- Em producao, CORS nao deve usar `*`.
- Buckets S3 na infra AWS sao privados, criptografados e exigem SSL.

## Documentacao complementar

- `docs/gestao-completa.md`: fluxo completo do CRM, operação, financeiro, app/offline, permissões e integrações pendentes.
- `docs/revisao-logica-componentes.md`: correções de regras de negócio, sessão, componentes e consistência entre módulos, com a cobertura de validação.
- `docs/implementacao-etapas.md`: andamento das adaptações inspiradas na análise funcional.
- `docs/BLUEPRINT.md`: arquitetura serverless, RBAC, modelagem DynamoDB, seguranca e fases futuras.
- `docs/EXTERNAL_APIS.md`: notas sobre integracoes externas.
- `mobile/README.md`: detalhes do app mobile, APK e updates.
- `backend/itinerary-service/README.md`: endpoints e variaveis do backend.
- `docs/neon.md`: conexao Neon/PostgreSQL, migracoes, importacao de dados e PDFs.
- `infra/README.md`: deploy AWS/CDK e configuracoes de seguranca.
