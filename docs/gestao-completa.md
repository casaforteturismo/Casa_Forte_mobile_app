# Gestão Casa Forte: módulos internos

Implementação de 18/12/2026 na API local, CRM web e experiência do viajante. As conexões externas foram adiadas pelo usuário para a última etapa.

## Fluxo de trabalho

1. Em **Relacionamento**, cadastre um interessado e sua próxima ação. O contato comercial não cria uma conta de passageiro. Acompanhe o funil e a agenda em **Tarefas**; atualize os dados pessoais em **Contatos**.
2. Em **Fornecedores** e **Biblioteca**, mantenha os prestadores e os textos reutilizáveis, destinos, hotéis, passeios, roteiros e modelos de contrato. Arquivar um registro preserva as referências existentes.
3. Em **Propostas**, selecione a oportunidade e inclua os serviços, quantidades, preços, desconto, condições, datas e moeda. Cada revisão preserva o conteúdo anterior. Gere o link para o comprador ou imprima/salve como PDF pelo navegador.
4. O comprador pode aceitar a versão pelo link; a equipe também pode registrar um aceite recebido por outro canal. Use **Atualizar proposta** para consultar um aceite feito fora da sessão atual.
5. Converta a proposta aceita. A operação cria a venda, a viagem, os serviços, o checklist e os lançamentos financeiros. Também permite usar a viagem já vinculada à oportunidade. A versão aceita e seus valores ficam preservados; repetir a conversão retorna a mesma venda.
6. Em **Operação e grupos**, selecione a viagem. Cadastre passageiros, comprador e líder do grupo; vincule contas de clientes quando o acesso ao portal for necessário. Defina capacidade e quartos. Gerencie vários serviços com fornecedores, localizadores, horários e fusos, além das pendências operacionais.

Administradores podem transferir a carteira pelo campo **Responsável pela viagem** no formulário de edição em **Viagens**. O responsável é atualizado nos registros comerciais e operacionais vinculados. O cancelamento de viagens com venda ativa é feito em **Vendas**, para manter o controle financeiro e os reembolsos coerentes. O período da viagem deve incluir as datas dos serviços ativos e dos roteiros salvos/publicados.
7. Monte o roteiro diário, salve o rascunho e publique. O passageiro consulta somente a versão publicada. PDFs podem ser liberados para a viagem inteira ou para participantes selecionados desde o upload. A revisão administrativa, quando exigida, continua sendo aplicada pela API.
8. Em **Vendas** e **Financeiro**, acompanhe contas a receber e a pagar, custos e comissões. Registre baixas parciais, consulte o histórico, estorne registros incorretos e parcele lançamentos sem baixas. O parcelamento mantém o original cancelado no histórico e preserva o total em centavos. Cancelar uma venda gera obrigações de reembolso para valores já baixados.
9. Em **Contratos**, gere o documento com um modelo da biblioteca e os dados da venda. Há impressão/PDF, compartilhamento, confirmação de leitura e anulação com preservação do histórico.
10. Em **Pós-venda**, registre ocorrências, próximos contatos e pesquisas de satisfação. As respostas alimentam os **Relatórios**, que também mostram conversão, motivos de perda, embarques, valores contratados e margem prevista, com filtros e exportação CSV.

## Configurações compartilhadas

Em **Configurações**, administradores mantêm logo, cores, nome da empresa/portal, identificação empresarial, atendimento, termos/privacidade, textos padrão, tags, motivos de perda e atalhos de texto. As sugestões e os atalhos publicados aparecem no formulário de oportunidades.

Salvar modifica o rascunho. **Publicar versão salva** aplica essa versão ao portal e ao app. O histórico permite restaurar uma publicação como novo rascunho. Atualizações exigem a versão previamente lida para impedir sobrescrita silenciosa entre sessões.

As permissões de financeiro e manutenção de catálogo podem ser concedidas a integrantes da equipe. Os vendedores continuam limitados à própria carteira. Administradores têm acesso global. O endpoint público de identidade não inclui permissões internas.

## Rotinas e notificações

O processo da API verifica as rotinas na inicialização e a cada minuto. Os avisos ficam persistidos por usuário, com controle de leitura e chaves para evitar repetições da mesma ocorrência:

- Retornos de hoje e tarefas vencidas.
- Alterações de viagem e publicação de roteiro/serviços.
- Documentos liberados, respeitando seus destinatários.
- Compromissos confirmados nas próximas 24 horas, considerando o fuso do serviço.
- Acompanhamento de pós-venda após o retorno, segundo o prazo publicado nas configurações.

O servidor deve estar em execução para processar as rotinas. Esta etapa entrega avisos dentro do portal e do aplicativo; envios por WhatsApp, e-mail comercial e push dependem dos provedores da etapa externa.

## Portal e aplicativo do viajante

Passageiros vinculados a um grupo consultam a viagem mesmo quando não são o comprador principal. Cada usuário vê os próprios dados de participante, serviços autorizados, roteiro publicado, checklist pessoal, pesquisas e PDFs liberados para ele. Custos, margens e notas internas não são incluídos na experiência do passageiro.

**Salvar viagem e PDFs para uso offline** guarda uma cópia explícita no dispositivo. No web, IndexedDB armazena a viagem e os PDFs, enquanto o service worker guarda apenas os arquivos públicos da aplicação. A sessão precisa continuar válida para reabrir o portal offline. O recurso requer HTTPS ou localhost e um navegador com service workers. No app, os PDFs são guardados no diretório privado do aplicativo e podem ser abertos pela folha de compartilhamento do sistema.

As cópias são separadas por usuário e removidas ao sair da conta. Refaça o salvamento com conexão após alterações para atualizar a cópia. Um arquivo já baixado/compartilhado para fora do sistema não pode ser recolhido remotamente.

No web, atualizar a cópia substitui os PDFs e o resumo da viagem em uma única transação; arquivos que deixaram de estar disponíveis são removidos dessa cópia. No app, gravações simultâneas e limpeza da conta são coordenadas para preservar as viagens e impedir gravações atrasadas após a saída.

## Persistência, acesso e cópias de segurança

Os módulos usam `crm` e `office` no banco JSON local. Bancos anteriores recebem as coleções ausentes sem substituir usuários, viagens ou documentos. Comandos internos validam uma cópia da base e só aplicam a alteração inteira após sucesso. As gravações passam pelo bloqueio do processo, usam substituição atômica do arquivo e controle de versões dos registros.

Antes da primeira substituição diária do banco, a API mantém `backups/db-AAAA-MM-DD.json` dentro de `LOCAL_DATA_DIR`. A data dessa cópia usa UTC. Essa cópia inclui os dados e metadados; os PDFs continuam no diretório `uploads`. Para uma cópia completa, preserve todo o diretório de dados. Para restaurar, pare a API, guarde uma cópia do estado atual e restaure um banco e seus uploads compatíveis antes de reiniciar. A cópia diária não substitui uma cópia externa ao computador.

Os links compartilhados usam tokens aleatórios, armazenados como hash, com validade de 30 dias. Novas revisões da proposta revogam links anteriores. A API verifica a carteira, o vínculo com a viagem e a audiência do documento. Alterar participantes ou destinatários revoga URLs de download previamente emitidas para aquela viagem.

O armazenamento JSON destina-se a uma única instância da API. Não execute várias instâncias escrevendo na mesma pasta. A infraestrutura Cognito/DynamoDB existente permanece independente: os novos endpoints de gestão desta entrega foram implementados na pilha local, sem deploy ou migração automática para AWS.

## Integrações que ficam para o final

A tela **Integrações** registra o escopo pendente. Os fornecedores serão definidos com o usuário: reservas, financeiro/bancos, WhatsApp Business, assinatura eletrônica e push. Nenhuma chave desses serviços foi solicitada ou inserida no código.

Baixas e reembolsos são registros de controle; não movimentam contas bancárias. A confirmação de leitura de um contrato não é uma assinatura eletrônica certificada. Reservas são registros operacionais inseridos pela equipe até a conexão com o fornecedor.

## Contratos e validação

As fontes dos tipos estão em `contracts/crm.types.ts` e `contracts/office.types.ts`. Gere as cópias com:

```powershell
node scripts/generate-crm-contract.mjs
node scripts/generate-office-contract.mjs
```

Os testes cobrem isolamento de carteira e participante, publicação, versões, privacidade dos links, conversão idempotente, rollback, concorrência de baixas, parcelamento em centavos, estornos, reembolsos, roteiro publicado, notificações, horários com mudança de fuso, checklist individual e armazenamento offline. Builds do backend/web e exportação iOS complementam a verificação automatizada; a exportação não equivale a um teste em aparelho físico.

O roteiro de validação no navegador usa dados isolados e percorre cadastro de fornecedor/modelo, versões de proposta, aceite público, conversão, grupos, serviços, roteiro, PDF privado, acesso dos passageiros, recarga offline, financeiro, contrato, pesquisa, CSV e configurações publicadas, além das telas administrativas em largura de celular.
