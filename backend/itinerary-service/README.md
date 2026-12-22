# Itinerary Service

Lambdas Node.js + TypeScript para os fluxos iniciais de viagens, documentos e roteiros.

O servidor Node da pilha principal tambem aceita **Neon/PostgreSQL** por
`DATABASE_URL`, incluindo todos os modulos e PDFs. Veja o [guia de configuracao,
migracao e importacao](../../docs/neon.md). Os scripts `local:start`, `local:dev`
e `db:*` carregam o arquivo `.env` automaticamente. As Lambdas AWS continuam
usando DynamoDB/S3.

## Gestão na API local

A pilha local também implementa o CRM completo: contatos/funil/tarefas, configurações publicadas, propostas versionadas, conversão em vendas, operação de grupos, fornecedores/biblioteca, financeiro, contratos, pós-venda e notificações. Consulte o [guia operacional](../../docs/gestao-completa.md) e a [matriz de acesso](../../docs/roles-and-permissions.md).

| Método | Rota | Acesso |
| --- | --- | --- |
| GET | `/agency` | Identidade e atendimento publicados; sem permissões internas |
| GET | `/crm` | Equipe, conforme carteira |
| POST/PUT | `/crm/opportunities[/{id}]`, `/crm/tasks[/{id}]` | Equipe, conforme carteira e versão |
| GET | `/office` | Equipe; custos/financeiro conforme permissão |
| POST | `/office/commands` | Comandos tipados em `contracts/office.types.ts`, com autorização no servidor |
| POST | `/public/action` | Token de compartilhamento; proposta, documento ou pesquisa específicos |
| GET | `/trips/{id}/experience` | Usuário autorizado na viagem ou no grupo |
| POST | `/trips/{id}/checklist` | Checklist individual, com versão |
| POST | `/trips/{id}/survey/{caseId}` | Resposta de pesquisa do viajante autorizado |
| GET | `/notifications` | Avisos do próprio usuário |
| POST | `/notifications/read` | Marcar avisos próprios como lidos |

As gravações do banco local são atômicas dentro de um único processo. O servidor preserva uma cópia diária anterior à primeira substituição em `LOCAL_DATA_DIR/backups`; os arquivos PDF precisam ser incluídos separadamente na cópia completa do diretório de dados. As rotinas internas executam na inicialização e a cada minuto enquanto o processo estiver ativo.

Os novos endpoints desta seção não foram migrados para as Lambdas/DynamoDB. Provedores de reservas, WhatsApp, financeiro, push e assinatura eletrônica serão conectados na etapa final definida pelo usuário. O controle financeiro interno não executa transações bancárias; os contratos registram confirmação de leitura.

## Responsabilidades

- Listar viagens acessiveis por cliente, vendedor ou admin.
- Validar Access Token do Amazon Cognito.
- Identificar usuario autenticado e grupos RBAC.
- Autorizar `CLIENT`, `SELLER` ou `ADMIN` conforme propriedade da viagem.
- Validar payload de roteiro.
- Associar documentos ja cadastrados no S3 e registrados no DynamoDB.
- Persistir roteiro e log de auditoria em transacao DynamoDB.
- Listar documentos da viagem.
- Gerar Presigned URLs para upload/download seguro de PDFs.
- Consultar status de voo via FlightAware AeroAPI por rota interna protegida.
- Consultar aeroportos/cidades e companhias via Skyscanner por rotas internas protegidas.

## Variaveis de ambiente

```bash
TABLE_NAME=TravelPlatformTable
DOCUMENTS_BUCKET_NAME=travel-documents-dev
USER_POOL_ID=us-east-1_xxxxxxxxx
USER_POOL_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxx
AWS_REGION=us-east-1
FLIGHTAWARE_API_KEY_SECRET_ID=arn:aws:secretsmanager:...
SKYSCANNER_API_KEY_SECRET_ID=arn:aws:secretsmanager:...
```

## Endpoints

```http
GET /trips
Authorization: Bearer <cognito-access-token>
```

```http
POST /trips/{tripId}/itineraries
Authorization: Bearer <cognito-access-token>
Content-Type: application/json
```

```http
GET /trips/{tripId}/documents
Authorization: Bearer <cognito-access-token>
```

```http
POST /trips/{tripId}/documents/{documentId}/status
Authorization: Bearer <cognito-access-token>
Content-Type: application/json
```

Use `{"status":"AVAILABLE"}` to release or `{"status":"ARCHIVED"}` to archive a document. The API enforces role, trip ownership and review policy before changing the status.

```http
POST /trips/{tripId}/documents/upload-url
Authorization: Bearer <cognito-access-token>
Content-Type: application/json
```

```http
POST /trips/{tripId}/documents/{documentId}/download-url
Authorization: Bearer <cognito-access-token>
```

```http
GET /integrations/flights/{flightNumber}/status?date=2026-09-11
Authorization: Bearer <cognito-access-token>
```

Retorna status operacional via FlightAware, incluindo confirmacao do voo,
cancelamento, atraso, portao/terminal quando o provedor informar e uma
observacao pronta para exibicao ao passageiro.

```http
GET /integrations/airports?query=Lisboa&locale=pt-BR
Authorization: Bearer <cognito-access-token>
```

```http
GET /integrations/carriers
Authorization: Bearer <cognito-access-token>
```

## Payload

```json
{
  "title": "Roteiro Paris premium",
  "days": [
    {
      "date": "2026-09-11",
      "summary": "Chegada e ambientacao",
      "activities": [
        {
          "time": "10:30",
          "title": "Transfer para o hotel",
          "type": "TRANSFER",
          "location": {
            "name": "Charles de Gaulle Airport",
            "placeId": "google-or-mapbox-place-id"
          }
        }
      ]
    }
  ],
  "documentIds": ["doc_001"]
}
```

## Scripts

```bash
npm install
npm run typecheck
npm run build
```

## Servidor local

Clientes novos definem a própria senha por um convite enviado automaticamente por SMTP. Consulte [ativação de clientes](../../docs/client-activation.md) para configurar o remetente, a URL pública, as credenciais de envio e a alternativa AWS. Sem a configuração, o cadastro mostra erro de envio e não cria uma conta com senha definida pelo administrador.

O servidor local escuta somente em loopback (`127.0.0.1`). No primeiro uso, configure `LOCAL_BOOTSTRAP_ADMIN_EMAIL` e `LOCAL_BOOTSTRAP_ADMIN_PASSWORD`; a senha exige pelo menos 12 caracteres, maiuscula, minuscula, numero e simbolo. As contas de demonstracao antigas sao desativadas na migracao sem apagar viagens ou documentos.

Use `LOCAL_PUBLIC_BASE_URL=https://...` somente atras de um proxy TLS local. O proxy deve sobrescrever `X-Real-IP`. `LOCAL_CORS_ORIGINS` aceita uma lista separada por virgulas de origens exatas; wildcard nao e permitido. O padrao permite apenas as origens locais do Vite.

`LOCAL_REQUIRE_DOCUMENT_REVIEW=true` exige que um administrador libere documentos pendentes. Por padrao (`false`), vendedores podem liberar documentos das proprias viagens; arquivar continua restrito a administradores. Upload local usa `POST /uploads/{uploadId}` com `multipart/form-data` e o campo `file`, limitado a 25 MiB.
