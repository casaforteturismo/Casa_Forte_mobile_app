# Testes de deploy no Render

Este setup cria um único Web Service para API e painel. O blueprint aponta para o schema `casa_forte` já provisionado no Neon por meio de `DATABASE_URL`; as credenciais ficam somente nas variáveis secretas do serviço. `APP_HOSTING_MODE=render` permite escuta na interface de rede do Render e usa a porta `LOCAL_API_PORT`; o modo local continua limitado a loopback.

## Criar o serviço

No Render, conecte o repositório Casa Forte e escolha Blueprint, usando `render.yaml` na raiz. O serviço chama-se `casa-forte-api-staging`, está na região Ohio e fica sem deploy automático. As variáveis com `sync: false` devem ser preenchidas no painel Render:

| Variável | Valor |
| --- | --- |
| `DATABASE_URL` | Connection string pooled do Neon, usuário restrito `casa_forte_api_676dc9e0`, `sslmode=verify-full` |
| `LOCAL_PUBLIC_BASE_URL` | A origem HTTPS atribuída ao Web Service Render, sem path |
| `CLIENT_ACTIVATION_BASE_URL` | Mesma origem pública HTTPS do portal servido pela API |
| `LOCAL_CORS_ORIGINS` | Mesma origem HTTPS, sem `/` final |
| `LOCAL_BOOTSTRAP_ADMIN_EMAIL` | E-mail administrativo autorizado pela Casa Forte |
| `LOCAL_BOOTSTRAP_ADMIN_PASSWORD` | Senha nova e forte para o ambiente de testes |
| `CLIENT_ANDROID_APP_URL` | Link https do APK de QA ou instrução de instalação definida para a equipe |

Não inclua aspas na connection string do painel. O blueprint define a senha inicial de bootstrap como secret não sincronizado. Guarde-a no gerenciador de senhas da equipe; o administrador continua sendo criado/recuperado pelo processo de bootstrap da API. SMTP não faz parte desta primeira rodada; login de clientes existentes continua disponível, mas convites e reenvios exigem configurar credenciais SMTP antes do primeiro cadastro de cliente.

Depois de salvar as variáveis, faça Manual Deploy. O health check `/health` consulta o schema no Neon e só fica saudável quando o banco responde. Confira a aba Logs para o commit implantado e não publique connection strings nos logs ou tickets.

## Build conectado no Android

O perfil EAS `render-staging` define modo conectado, mas exige a URL pública no ambiente `preview` do projeto Expo. Cadastre `EXPO_PUBLIC_API_BASE_URL` com a origem HTTPS do Render, sem path ou query. O preflight `app.config.js` barra build se a URL não for pública HTTPS ou se a demo estiver ligada. Então, na pasta `mobile`:

```powershell
npm.cmd run build:android:render-staging
```

Esse é um APK interno assinado pelo EAS, separado da distribuição de loja. Instale no Android e valide `/health`, login cliente, dados da própria viagem, isolamento entre clientes e upload/download de PDF. Teste convites somente depois de configurar SMTP e uma URL HTTPS de ativação.

## Isolamento e cuidados

- O Render staging aponta ao schema `casa_forte` do Neon configurado em `DATABASE_URL`; não usar para testes destrutivos ou contas reais sem aprovação operacional.
- Não envie `.env`, `.env.bootstrap`, senhas ou a URL do Neon para Git, EAS, APK ou mensagens. Apenas a URL pública HTTPS da API entra no build mobile.
- O plano `starter` mantém o serviço ativo durante os testes. Se o Render mostrar indisponibilidade regional/planos, resolva isso no painel Render antes de trocar a região.
- Apagar o Web Service não apaga as tabelas Neon. Remova o serviço e as variáveis no Render quando a rodada terminar; mantenha o banco/schema para preservar dados.
- A primeira rodada ainda depende de acesso ao projeto EAS existente. Se a conta logada não tiver permissão, solicite acesso ao proprietário antes de iniciar o build remoto.

## Limites atuais

A aplicação mantém o estado em um único JSONB e bytes de PDFs em `bytea`, com uma revisão otimista global. É adequado para QA inicial e baixo volume; observar latência, conflitos HTTP 409, memória e tamanho de PDFs antes de aumentar tráfego. O health check confirma conexão com Neon, não entrega SMTP nem valida credenciais de cliente.
