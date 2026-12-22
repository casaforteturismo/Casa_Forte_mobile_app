# Revisão da lógica e dos componentes

Revisão de 18/12/2026 sobre a versão local do CRM, os componentes web/mobile e a infraestrutura existente. As conexões com provedores externos continuam reservadas para a etapa final.

## Correções aplicadas

| Problema identificado | Comportamento corrigido |
| --- | --- |
| Alterar o status de uma viagem podia ignorar o cancelamento financeiro da venda | Viagens com venda ativa exigem o cancelamento em Vendas, preservando baixas e obrigações de reembolso |
| O funil permitia alterar o fechamento de uma oportunidade com venda ativa | Etapa, viagem e responsável permanecem coerentes com a venda; cancelamentos e transferências usam os fluxos vinculados |
| Transferir a viagem deixava vendas e financeiro em outra carteira | A transferência administrativa propaga o responsável a oportunidades, vendas, lançamentos, pós-venda e pendências; as versões são incrementadas |
| A interface não oferecia a atribuição administrativa usada pelo backend | O formulário de viagem inclui Responsável pela viagem e informa o efeito da transferência |
| Reduzir o período podia deixar reservas e roteiros fora da viagem | O servidor confere serviços ativos e dias dos roteiros salvos/publicados antes de aceitar as novas datas |
| Cancelar uma venda deixava serviços confirmados e o funil ganho | Serviços são cancelados e o funil registra a perda com o motivo do cancelamento |
| Repetir a confirmação de leitura pela equipe substituía a identificação anterior | O primeiro registro é preservado; repetição não troca nome ou data |
| Identificadores e status inválidos podiam chegar à lógica de gravação | A API valida os tipos, o status, os vínculos de cliente e as novas atribuições à equipe |
| Novas viagens de propostas usavam sempre a imagem de Lisboa | A seleção usa o destino; a regra é compartilhada entre os fluxos local e AWS, sem exigir configuração AWS na API local |
| Respostas atrasadas podiam substituir dados de outra sessão, atualização ou viagem | Os dados do portal são remontados por sessão; carregamentos usam revisões para ignorar respostas superadas, inclusive no app |
| Filtros e formulários persistiam entre módulos ou parâmetros de navegação | Os componentes são reinicializados ao mudar o módulo, os parâmetros da viagem ou o token público |
| Um identificador de viagem inexistente selecionava a primeira viagem da carteira | A operação apresenta a ausência da viagem e exige uma nova seleção explícita |
| Falhas ao carregar reservas e roteiro podiam resultar em uma seção vazia | Web e app apresentam carregamento, mensagem de erro e nova tentativa |
| A API web aceitava envelopes vazios e podia aguardar indefinidamente | Respostas sem dados são rejeitadas de forma controlada e as requisições têm prazo padrão |
| Salvar PDFs individualmente deixava cópias parciais ou arquivos antigos no web | A viagem e todos os PDFs são substituídos na mesma transação IndexedDB, preservando a versão anterior em caso de falha |
| Salvamentos simultâneos no app podiam perder uma viagem ou gravar após a limpeza da sessão | As gravações por conta são serializadas; a saída espera a limpeza e invalida salvamentos anteriores |
| Chaves offline normalizavam identificadores de conta distintos para minúsculas | Identificadores de conta preservam a distinção de maiúsculas e minúsculas |
| O preparo offline deixava temporizador e canal de mensagens ativos após concluir | Os recursos são encerrados no sucesso ou na falha |
| O painel incluía pendências de viagens encerradas ou canceladas | O indicador operacional considera viagens ainda em operação |

## Cobertura da revisão

| Camada | Componentes e fluxos verificados |
| --- | --- |
| API | Autenticação, ativação, perfis, carteira comercial, propostas, vendas, grupos, documentos, financeiro, contratos, pesquisas, notificações, datas, fusos e gravação local |
| Web | Navegação e sessão, layouts, configurações, catálogo, contatos, funil/tarefas, propostas e links públicos, operação, financeiro, contratos, pós-venda, relatórios, portal do passageiro, calendário, horário, cidades e armazenamento offline |
| Mobile | Autenticação, administração, viagens e documentos, reservas/roteiro publicados, checklist, pesquisa, downloads, mapas, atendimento e armazenamento por conta; verificação de tipos e exportação iOS |
| Infraestrutura | Suíte CDK existente, verificação de tipos e compilação, sem deploy |

Os testes automatizados abrangem 141 casos no backend, 50 no web, 67 no mobile e 20 na infraestrutura: 278 casos. Os novos casos verificam os desvios de cancelamento, a coerência do fechamento, a transferência de carteira, as datas de serviços/roteiros, a preservação de leitura, os dados inválidos da API e a concorrência do armazenamento offline.

A validação no navegador usa bases isoladas e inclui o fluxo completo de proposta até pós-venda, navegação entre módulos, troca de token público, documentos por passageiro, recarga offline, atualização dos PDFs salvos, respostas atrasadas entre contas, erros de carregamento e transferência administrativa. O funil e os componentes de horário/cidades também possuem roteiros de navegador próprios.

Esta validação não substitui testes em aparelhos físicos, homologação com usuários ou testes das integrações externas. A versão local continua usando uma única instância da API e o banco JSON; os novos módulos não foram implantados em AWS.
