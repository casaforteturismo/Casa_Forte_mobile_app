# Ativação de acesso do cliente

No painel web, o administrador cadastra o cliente com nome e e-mail. O convite inclui a senha temporária individual, o link de ativação no navegador e os links de instalação do iOS e do Android quando configurados. O administrador não informa nem recebe a senha ou o token de ativação. O aplicativo Android/iOS é exclusivo para o cliente acessar suas viagens e concluir o primeiro acesso.

No app, o cliente toca em **Primeiro acesso**, informa o e-mail e a senha temporária e define a senha definitiva. A alternativa no navegador é a página `/activate-account`. O token fica no fragmento do link, é removido da barra de endereço e permanece somente na memória da página. Os dois caminhos consomem o mesmo convite.

O convite vale por 24 horas e só pode ser usado uma vez. O cadastro aparece como aguardando definição de senha e ainda não permite login. O administrador pode reenviar o convite pela lista de clientes; o novo convite substitui o anterior. Contas existentes mantêm suas senhas, sessões e viagens.

## Configurar o envio local

Use um serviço SMTP com remetente autorizado. Não configure credenciais no frontend, no app, no código ou em arquivos versionados.

1. Copie `backend/itinerary-service/.env.example` para `.env` no mesmo diretório.
2. Configure `CLIENT_ACTIVATION_BASE_URL` com a origem HTTPS pública do portal, acessível pelo celular do cliente. Não use `localhost`, `127.0.0.1` ou `10.0.2.2` para convites reais.
3. Preencha `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` e `MAIL_FROM` com os dados do serviço. A porta 465 usa `SMTP_SECURE=true`; a porta 587 usa `SMTP_SECURE=false`, com STARTTLS obrigatório. Os certificados sempre são verificados.
4. Reinicie a API. `scripts/start-local-stack.ps1` carrega o `.env` do backend, se ele existir. Variáveis já definidas no processo têm precedência.

Depois de disponibilizar o app, preencha `CLIENT_IOS_APP_URL` e `CLIENT_ANDROID_APP_URL` com os endereços HTTPS oficiais. Enquanto estiverem em branco, o convite inclui a senha temporária e o acesso pelo navegador.

Sem configuração válida ou se o serviço não aceitar a mensagem, o cadastro informa erro e não confirma o envio. Um novo cliente não fica salvo quando o envio falha; corrija a configuração e tente novamente. Falha no reenvio mantém o cliente pendente e permite nova tentativa. Aceitação pelo SMTP confirma que o provedor recebeu a mensagem; a entrega na caixa de entrada depende do serviço, da configuração do domínio e dos filtros do destinatário.

Não existe envio para console, senha provisória compartilhada ou opção para ignorar TLS. Os testes substituem o transporte e não enviam mensagens reais.

## Alternativa AWS

O fluxo usa Cognito para a conta, DynamoDB para o estado do convite e SMTP para o e-mail. Configure o contexto CDK `clientActivationBaseUrl` com a origem HTTPS e `smtpConfigSecretArn` com o ARN completo de um segredo existente do Secrets Manager. O segredo contém um objeto JSON com as chaves `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` e `MAIL_FROM`. `SMTP_SECURE` aceita booleano ou string (`true`/`false`); `SMTP_PORT` pode ser string ou número. A URL pública permanece separada do segredo.

Os contextos opcionais `clientIosAppUrl` e `clientAndroidAppUrl` fornecem os links de instalação enviados no convite.

As funções de cadastro e reenvio recebem permissão de leitura somente nesse segredo. O template não contém a senha SMTP. Sem esses contextos, os demais recursos continuam disponíveis, mas convites retornam erro de configuração. A alteração da infraestrutura exige o processo habitual de revisão e implantação; este trabalho não publica nem implanta recursos.

`POST /auth/activate` é público e tem limite persistido por IP de 10 tentativas em 15 minutos, além do limite de tráfego da rota. O consumo do token usa uma condição atômica antes de definir a senha. Se uma execução for interrompida, o administrador pode reenviar depois de dois minutos, desde que a conta ainda esteja pendente. O token consumido nunca é reativado. E-mail só é marcado como verificado após apresentação do token válido. A conta deve continuar habilitada e pertencer exclusivamente ao grupo `CLIENT`.

## Contrato e verificações

O contrato está em `contracts/client-activation.schema.json`. Para gerar os tipos compartilhados:

```powershell
node scripts/generate-client-activation-contract.mjs
node scripts/generate-client-activation-contract.mjs --check
```

As rotas seguem o envelope existente `success/data/error`:

- `POST /users`, autenticado como administrador, recebe `{name, email, role: "CLIENT"}` e retorna o cliente pendente com `invitationSent: true`. Um campo `password` é recusado para clientes.
- `POST /users/{userId}/activation-email`, autenticado como administrador, reenvia o convite de um cliente pendente e retorna `{sent: true}`.
- `POST /auth/activate` recebe `{token, password}` no navegador ou `{email, temporaryPassword, password}` no app e retorna `{activated: true}`. Em ambos, `password` é a senha definitiva escolhida pelo cliente. A ativação não cria uma sessão automaticamente.

A senha exige de 12 a 128 caracteres, com maiúscula, minúscula, número e símbolo, sem espaços. Vendedores e administradores mantêm o cadastro atual.
