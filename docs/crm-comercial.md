# CRM comercial

O painel web da pilha local agora permite acompanhar interessados e oportunidades antes da criação de uma viagem. Os menus **Relacionamento** e **Tarefas** aparecem para administradores e vendedores.

## Funcionalidades

- Cadastro de interessado sem criação de usuário, envio de convite ou acesso ao aplicativo.
- Reutilização do mesmo contato em várias oportunidades.
- Vínculo opcional a um cliente existente e a uma viagem compatível.
- Sete etapas: Novo contato, Qualificação, Preparando proposta, Proposta enviada, Negociação, Ganha e Perdida.
- Motivo obrigatório ao marcar uma oportunidade como perdida.
- Responsável, origem, destino, orçamento estimado em reais, tags e observações internas.
- Próxima ação criada como tarefa no cadastro de oportunidades em aberto.
- Quadro por etapas e visualização em lista, com busca e filtros de responsável e etapa.
- Tarefas com data, edição, conclusão, reabertura e filtros de vencidas, hoje, abertas e concluídas.
- Histórico com autor e momento das alterações e das ações sobre tarefas.
- Acesso às oportunidades pela ficha do cliente e retorno à viagem vinculada.

O funil está conectado aos módulos de propostas, vendas e operação. Uma proposta aceita pode ser convertida em venda e viagem, com serviços e lançamentos financeiros, sem duplicar a conversão. Consulte [Gestão completa](gestao-completa.md) para o fluxo e seus limites.

## Regras de acesso e consistência

- Administradores consultam toda a operação e atribuem responsáveis ativos.
- Vendedores acessam oportunidades da própria carteira, seus contatos, tarefas e histórico.
- A mudança de responsável transfere o acesso às tarefas da oportunidade. O vendedor anterior perde esse acesso.
- Clientes autenticados não acessam as rotas de CRM.
- Referências a clientes e viagens são verificadas na API para o autor da operação e para o responsável escolhido.
- Atualizações exigem a versão lida anteriormente. Em caso de edição concorrente, a API retorna 409 e preserva o registro já salvo.
- Marcar uma oportunidade como ganha ou perdida não conclui automaticamente suas tarefas. O responsável decide o que concluir ou reagendar.
- Tarefas são registradas e destacadas no painel. As rotinas do servidor geram lembretes internos persistentes; envios por provedores externos ficam para a última etapa.

## Persistência e compatibilidade

Os registros ficam na propriedade `crm` do banco local, junto dos demais dados da aplicação. Bancos anteriores recebem uma coleção vazia durante a leitura; os usuários, viagens e documentos existentes são preservados. Não existe semeadura de oportunidades na aplicação de produção.

O orçamento é armazenado em centavos inteiros. O vencimento da tarefa representa uma data de calendário, sem conversão para UTC na exibição. O registro de contato é independente do usuário autenticado.

O módulo foi integrado à API local. A navegação não é exibida na configuração Cognito/AWS, cujos endpoints comerciais ainda não foram implementados.

## API local

Todas as rotas exigem Bearer token de um integrante autorizado da equipe.

| Método | Rota | Resultado |
| --- | --- | --- |
| GET | `/crm` | Contatos, oportunidades, tarefas, eventos e referências permitidas à carteira |
| POST | `/crm/opportunities` | Cria contato ou reutiliza contato e cria oportunidade com a próxima ação |
| PUT | `/crm/opportunities/{id}` | Atualiza os campos e/ou a etapa; exige `version` |
| POST | `/crm/tasks` | Cria tarefa vinculada à oportunidade |
| PUT | `/crm/tasks/{id}` | Atualiza data, título e/ou situação; exige `version` |

Os contratos de tipos têm origem em `contracts/crm.types.ts`. Após alterá-los, gere as cópias do backend e do web:

```powershell
node scripts/generate-crm-contract.mjs
```

## Validação

Os testes de domínio cobrem isolamento de carteira, referências, transferências de responsável, validação de dados, reaproveitamento de contato, motivos de perda e versões concorrentes.

Os testes da API cobrem autenticação, atualização de banco anterior, persistência, gravações concorrentes e tentativa de modificar tarefas de outra carteira. Os testes do web cobrem valores em reais e regras de vencimento/próxima ação.

O roteiro de navegador para esta entrega inclui:

1. Criar oportunidade sem conta no app; recarregar e conferir persistência.
2. Alterar a etapa e registrar motivo de perda.
3. Criar tarefa vencida, concluir e conferir os filtros e o histórico.
4. Editar em duas sessões e conferir a recusa de sobrescrita.
5. Abrir o comercial pela ficha de cliente e vincular viagem existente.
6. Conferir quadro, lista e formulário em tela pequena.
7. Entrar como vendedor e verificar a carteira exibida.

## Módulos complementares

Configurações compartilhadas, contatos, propostas versionadas, conversão, grupos, serviços, biblioteca, financeiro, contratos, pesquisas e notificações internas foram implementados. O guia está em [Gestão completa](gestao-completa.md). As integrações externas foram adiadas pelo usuário; a análise de referência permanece em [Análise funcional](analise-tripmee-casa-forte.md).
