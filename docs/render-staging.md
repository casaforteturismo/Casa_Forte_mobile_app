# Deploy de teste no Render

O serviço Render hospeda a API e o CRM web. O aplicativo Android é distribuído como APK e aponta para a URL HTTPS desse serviço.

## PostgreSQL no Render

Crie um PostgreSQL na mesma região do Web Service. Para testes curtos, o plano Free serve, mas o banco expira em 30 dias e não tem backups. Para manter os dados por mais tempo, escolha um plano pago; confira o preço e o armazenamento no painel antes de criar.

Na aba **Connect** do banco, copie a **Internal Database URL** e configure no Web Service:

| Variável | Valor |
| --- | --- |
| `DATABASE_URL` | URL interna completa copiada do Render PostgreSQL |
| `DATABASE_SSL_MODE` | `disable` |
| `APP_HOSTING_MODE` | `render` |
| `LOCAL_BOOTSTRAP_ADMIN_EMAIL` | E-mail de acesso administrativo |
| `LOCAL_BOOTSTRAP_ADMIN_PASSWORD` | Senha forte, exclusiva, criada no Render |

`DATABASE_SSL_MODE=disable` só se aplica à URL interna do PostgreSQL dentro da rede privada do Render. Para Neon ou uma URL externa, deixe essa variável ausente; a API exige TLS verificado.

O primeiro início cria o schema vazio e o administrador informado. Não há migração automática dos dados do Neon.

## Serviço Web

Use a branch `main`, deixe Root Directory vazio e configure:

```text
Build: npm ci --prefix backend/itinerary-service && npm ci --prefix web && npm run build --prefix web && npm run build --prefix backend/itinerary-service
Start: node backend/itinerary-service/dist/local-server.js
```

O Render define `PORT` automaticamente. O app atende o CRM na raiz e a API no mesmo serviço. O Android usa a URL HTTPS pública mostrada no painel.

## Android

Depois que `/health` estiver saudável, configure `EXPO_PUBLIC_API_BASE_URL` no ambiente de build do Expo com a URL HTTPS do Render, sem caminho final, e gere o APK de QA com o perfil `render-staging`.

Não coloque `DATABASE_URL`, senhas ou credenciais do banco no APK, no GitHub ou em mensagens.
