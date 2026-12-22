# Banco de dados Neon

A API Node/TypeScript aceita PostgreSQL no Neon. Quando `DATABASE_URL` esta
definida, usuarios, sessoes, viagens, roteiros, CRM, financeiro, configuracoes,
notificacoes e arquivos PDF sao persistidos no Neon. Web e mobile continuam
acessando a API com as mesmas rotas e permissoes.

Sem `DATABASE_URL`, permanece o modo local em JSON e arquivos. Uma URL vazia,
invalida ou uma falha no Neon gera erro; nao ha troca automatica para uma base
local diferente. O servidor continua precisando de hospedagem e HTTPS para que
o painel e o aplicativo possam acessa-lo pela internet.

## Conexao

No projeto Neon da imagem (`round-king-93644990`), selecione a branch
`production` e o banco `neondb`. Em **Connect**, copie a connection string
completa com a senha e **Connection pooling** ativado. A branch mostrada esta
arquivada; a primeira conexao pode reativa-la.

No diretorio `backend/itinerary-service`, crie `.env` a partir de `.env.example`
e configure:

```dotenv
DATABASE_URL=postgresql://ROLE:PASSWORD@ENDPOINT-pooler.us-east-2.aws.neon.tech/neondb?sslmode=verify-full
```

Use a string completa do seu console, incluindo outros parametros existentes.
O backend exige TLS com certificado verificado nas conexoes remotas. A senha
fica somente no backend: nunca em `VITE_*`, `EXPO_PUBLIC_*`, Git ou codigo do
aplicativo. `.env` ja esta excluido do versionamento e do pacote EAS.

Opcionalmente, copie tambem a URL com **Connection pooling** desativado para
`DATABASE_DIRECT_URL`. Os comandos administrativos usam essa variavel quando
presente; a API usa `DATABASE_URL`. O endpoint direto e recomendado para
ferramentas administrativas e backups, conforme a
[documentacao de conexoes do Neon](https://neon.com/docs/connect/choose-connection).
Esta migracao usa somente transacoes e um bloqueio limitado a transacao, sendo
compativel tambem com o endpoint pooled.

## Criacao das tabelas

Com Node.js 22.12+ e npm, execute em `backend/itinerary-service`:

```powershell
npm.cmd ci
npm.cmd run db:migrate
npm.cmd run db:check
```

Esses comandos carregam `.env` automaticamente, sem imprimir a connection
string. O schema `casa_forte` possui:

| Tabela | Conteudo |
| --- | --- |
| `schema_migrations` | Versoes das migracoes aplicadas |
| `app_state` | Estado da aplicacao em JSONB, revisao e data de atualizacao |
| `document_files` | PDFs binarios por `document_id`, com limite de 25 MiB por arquivo |

As migracoes sao transacionais e repetiveis. Nao alteram tabelas de outros
schemas. Na primeira criacao, a role precisa poder criar o schema e suas
tabelas. Se um administrador ja provisionou `casa_forte` para uma role propria
da API, essa role pode administrar somente o schema, sem permissao para criar
outros schemas ou gerenciar roles/bancos. A API tambem verifica/aplica as
migracoes ao iniciar.

## Dados existentes

Se ja existir `backend/local-data/db.json`, pare a API e importe antes de
iniciar com Neon:

```powershell
npm.cmd run db:import-local
```

O comando le `../local-data`, ou `LOCAL_DATA_DIR` quando configurado. Copia
todo o estado e os PDFs de `uploads/{documentId}.pdf`, incluindo o CRM e os
modulos operacionais. Caminhos absolutos da maquina antiga sao removidos dos
metadados; os PDFs passam a ser recuperados pelo identificador no PostgreSQL.
Sessoes antigas com tokens em texto sao convertidas para hashes.

A importacao usa uma unica transacao: arquivo ausente, invalido ou erro de
gravacao cancela toda a copia. PDFs maiores que 25 MiB nao sao importados.
Arquivos locais de origem sao preservados. Uma base Neon que ja contenha
estado da aplicacao recusa a importacao, evitando substituir dados existentes.
Para uma tentativa em outra base, selecione outra branch/banco vazio; nao
apague tabelas de producao para repetir a importacao.

A inicializacao recusa criar uma base vazia se encontrar um `db.json` local e
o Neon ainda nao tiver estado, indicando este comando de importacao.

## Administrador e inicializacao

Em uma base nova sem administrador, informe as variaveis de bootstrap antes
de iniciar, conforme o README principal:

```powershell
$env:LOCAL_BOOTSTRAP_ADMIN_EMAIL = Read-Host "E-mail do administrador"
$adminSecret = Read-Host "Senha forte do administrador" -AsSecureString
$env:LOCAL_BOOTSTRAP_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new("", $adminSecret).Password
npm.cmd run local:start
```

A senha exige 12 caracteres, maiuscula, minuscula, numero e simbolo. Depois da
criacao, remova as variaveis da sessao e eventuais valores de bootstrap do
`.env`. Bases importadas com administrador ativo preservam suas credenciais.

Quando a configuracao inicial gerar `.env.bootstrap`, esse arquivo local e
ignorado pelo Git e contem o e-mail e a senha inicial. Ele e usado somente
na primeira inicializacao explicita com `--env-file=.env.bootstrap`; os
comandos normais continuam carregando apenas `.env`. Guarde a senha em local
seguro e remova `.env.bootstrap` quando nao precisar mais da copia inicial.

Tambem e possivel iniciar tudo pela raiz com
`scripts/start-local-stack.ps1`, que ja carrega o `.env` do backend. Configure
SMTP para convites de clientes e `LOCAL_PUBLIC_BASE_URL`/proxy HTTPS para acesso
remoto, conforme [ativacao de clientes](client-activation.md).

## Operacao e limites desta integracao

As operacoes preservam o modelo de estado agregado que a API ja utiliza. Toda
leitura carrega o estado JSONB e toda gravacao atualiza esse agregado. Nao se
trata de uma modelagem relacional por entidade: esta implementacao atende a
transicao da pilha atual e exige avaliar volume e concorrencia antes de escalar.

As gravacoes usam revisao otimista no PostgreSQL. Se duas instancias alterarem
a mesma revisao, somente uma confirma; a outra recebe HTTP 409 e deve atualizar
os dados antes de repetir. No mesmo processo, as mutacoes continuam serializadas.
Metadados e bytes de um PDF sao confirmados ou revertidos na mesma transacao.

PDFs ocupam armazenamento do banco e entram no backup PostgreSQL. Acompanhe o
consumo no Neon; para grandes volumes de documentos, considere evoluir para
armazenamento de objetos privado. O limite de upload continua em 25 MiB.

`GET /health` devolve 503 quando o banco nao responde. A API nao imprime senhas
nem mensagens de erro do driver nas respostas HTTP. Rotinas de acompanhamento
continuam executando a cada minuto enquanto a API estiver ligada.

Para backup completo, use `pg_dump` com endpoint direto e inclua o schema
`casa_forte`; ele contem tanto os dados quanto os PDFs. As copias diarias em
`LOCAL_DATA_DIR/backups` pertencem somente ao modo JSON. Defina a retencao e
teste restauracao antes de depender exclusivamente do banco remoto.

A alternativa AWS/Lambda em `infra` continua usando seus repositorios
DynamoDB/S3; esta integracao Neon atende ao servidor Node usado pela pilha atual.

## Validacao

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

Os testes usam PostgreSQL embarcado (PGlite) e nao acessam contas reais. Cobrem
migracao, preservacao dos modulos, importacao, rollback, conflitos de revisao,
bootstrap/login, viagens concorrentes, upload/aprovacao/download/exclusao de
PDFs e indisponibilidade do banco. `db:check` valida a conexao configurada com
Neon; os testes locais nao substituem essa verificacao.
