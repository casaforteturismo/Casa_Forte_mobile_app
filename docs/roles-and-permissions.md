# Papéis e permissões

Esta matriz define o acesso esperado no portal e no aplicativo. A API deve aplicar as mesmas regras; ocultar uma tela no cliente não substitui autorização no servidor.

| Recurso | Administrador | Vendedor | Cliente |
| --- | --- | --- | --- |
| Aplicativo Android/iOS | Usar painel web | Usar painel web | Experiência do viajante |
| Contas de clientes e vendedores | Consultar e criar contas | Sem acesso à administração de contas | Sem acesso |
| CRM comercial (pilha local) | Gerenciar todas as oportunidades e atribuir responsáveis | Gerenciar oportunidades, contatos e tarefas da própria carteira | Sem acesso |
| Viagens | Consultar e gerenciar todas | Gerenciar viagens atribuídas à própria carteira | Consultar viagens próprias e grupos com vínculo ativo autorizado |
| Destinos turísticos | Cadastrar e atualizar destinos vinculados a qualquer viagem | Gerenciar destinos das viagens atribuídas | Consultar destinos das próprias viagens |
| Documentos e dados extraídos | Gerenciar documentos e revisar/liberar informações | Gerenciar documentos das viagens atribuídas, conforme a política de revisão | Consultar e baixar somente documentos próprios liberados |
| Configurações administrativas | Acesso administrativo | Sem acesso | Sem acesso |
| Propostas, vendas, operação, contratos e pós-venda (local) | Gerenciar globalmente | Gerenciar a própria carteira | Consultar somente a experiência publicada de suas viagens |
| Financeiro e custos (local) | Acesso global | Somente se autorizado nas configurações publicadas, dentro da própria carteira | Sem acesso |
| Fornecedores e biblioteca (local) | Consultar e manter | Consultar; manter apenas se autorizado | Sem acesso direto |
| Perfil e atendimento | Acesso conforme as telas disponíveis | Acesso conforme as telas disponíveis | Consultar a própria conta e solicitar atendimento |

## Regras de autorização

- O Administrador tem escopo global dentro da operação.
- O Vendedor permanece restrito às viagens associadas à sua conta e aos clientes dessa carteira.
- O Cliente não administra contas, viagens ou documentos. A consulta usa o `clientId` autenticado e, na API local, vínculos ativos de participante. Documentos com destinatários específicos exigem também esse vínculo individual.
- Viagens, destinos e documentos devem validar o papel e o vínculo no backend em toda leitura ou alteração.
- A interface pode ocultar opções sem permissão para facilitar o uso, mas o backend continua sendo a autoridade final.

## Estado da implementação

- A listagem e a criação de contas são feitas pela API; vendedores e clientes não podem listar ou criar contas administrativas.
- As viagens e os documentos são filtrados no servidor conforme o papel e o vínculo do usuário com a viagem.
- O CRM comercial local filtra oportunidades, contatos, tarefas e histórico por carteira. Mudanças de responsável e referências a viagens/clientes são verificadas no servidor. Consulte [CRM comercial](crm-comercial.md).
- O aplicativo Android/iOS aceita somente `CLIENT` e oferece a experiência de viagem. Contas `ADMIN`, `SELLER` e grupos Cognito mistos com esses papéis são recusados no login e na restauração da sessão; a gestão da operação é feita no painel web.
- Preferências salvas somente no navegador não alteram permissões do servidor e não são controles de segurança.
