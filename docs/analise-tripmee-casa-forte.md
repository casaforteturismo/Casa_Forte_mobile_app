# Análise da referência Tripmee e evolução do Casa Forte

Data: 18/12/2026. Escopo: produto, operação, interface e estrutura técnica.

## 1. Conclusão

A principal oportunidade é ampliar o Casa Forte de uma central de viagens e documentos para um sistema que acompanhe o atendimento desde o primeiro contato até a próxima compra. O investimento inicial recomendado é em oportunidades comerciais, tarefas e propostas conectadas às viagens existentes.

A referência ajuda a identificar módulos e fluxos. A implementação deve aproveitar nossos componentes e nossa estrutura de dados, com decisões próprias de navegação, organização e regras comerciais.

Esta análise não envolveu alterações nas funcionalidades da aplicação.

## 2. Evidências e limites

Foram utilizados três tipos de evidência:

- **Imagem fornecida:** tela de configurações autenticada, seus campos, navegação e prévia do app. A presença de um item de menu confirma que ele aparece na interface, mas não comprova todas as funções daquele módulo.
- **Fontes públicas:** páginas de apresentação da Tripmee e descrição do aplicativo. São informações divulgadas pelo produto, sem teste independente nesta análise.
- **Código local:** telas web, modelos de dados, API local, documentos de arquitetura e pontos do aplicativo mobile.

A sessão autenticada do Opera não estava conectada às ferramentas disponíveis. Portanto, não foram inspecionados os formulários e comportamentos internos de propostas, financeiro, contratos ou integrações. O Opera Browser Connector foi sugerido para permitir uma inspeção complementar da aba aberta. Nenhuma conexão foi presumida.

### Fontes públicas

1. [Apresentação pública da Tripmee](https://www.tripmee.com.br/): divulga funil comercial, tarefas, integração com WhatsApp, propostas, equipe e app do viajante.
2. [Página de apresentação detalhada](https://lp.tripmee.com.br/): descreve acompanhamento da jornada, roteiros, comunicação e relatórios. Não foi utilizada como comprovação de funcionamento interno.
3. [Tripmee na App Store](https://apps.apple.com/br/app/tripmee-app/id1604817890): descreve roteiro diário, vouchers, cartão de embarque, checklist e informações úteis ao viajante.

## 3. O que temos e o que precisa evoluir

| Área | Evidência no Casa Forte | Evolução recomendada |
| --- | --- | --- |
| Acesso | Perfis ADMIN, SELLER e CLIENT, com verificações na API | Permissões específicas por módulo e atribuição de carteira |
| Clientes | Cadastro, ativação, perfil, contato, CPF, nascimento, endereço, preferências e observações | Contatos comerciais sem acesso ao app, acompanhantes e histórico de relacionamento |
| Viagens | Origem, destino, período, situação, cliente e vendedor | Passageiros múltiplos, serviços estruturados e checklist operacional |
| Rota | Trechos, transporte, data, horário e coordenadas | Fusos horários e identificação estruturada de cidades |
| Documentos | Upload, download autorizado, status e extração de dados de PDFs | Controle de versões, vínculo ao passageiro/serviço e revisão de dados extraídos |
| Roteiros | Modelos de atividades, construção de roteiro no web e rotas de API | Edição operacional pela equipe, publicação, revisão e sincronização consistente |
| Indicadores | Contagens de viagens e clientes com dados da API | Conversão comercial, tarefas vencidas e resultados com origem rastreável |
| Configurações | Preferências gravadas no localStorage do navegador | Configurações da agência persistidas no servidor e compartilhadas com o app |
| Atendimento | Abertura de WhatsApp por link e contatos definidos em código/configuração | Responsável por cliente, histórico e, em etapa posterior, atendimento integrado |
| Voos | Código de integração com provedores e campos operacionais | Validar execução na pilha escolhida; distinguir consulta de status de alertas automáticos |
| Comercial/financeiro | Não encontrei módulos próprios de oportunidades, propostas, vendas e contas nos arquivos examinados | Novos domínios com regras, APIs e telas próprias |

O código de integração de voos não comprova que o serviço esteja configurado e funcionando no servidor local. Da mesma forma, uma opção de notificação na interface não comprova que exista um envio automático.

## 4. Análise dos módulos da referência

Os módulos abaixo aparecem no menu da imagem. As funcionalidades propostas para o Casa Forte são recomendações; o conteúdo das telas internas da Tripmee permanece a validar.

### 4.1 Home e indicadores

Criar uma página inicial de trabalho: retornos de hoje, propostas próximas do vencimento, embarques da semana, documentos pendentes e viagens em andamento. Cada indicador deve abrir uma lista filtrada dos registros que compõem o número.

O gestor precisa de visão geral; o consultor, de sua carteira. Indicadores financeiros entram quando os valores e movimentos estiverem registrados de forma confiável.

### 4.2 Relacionamento

Criar contatos e oportunidades com responsável, origem do contato, interesses, orçamento informado, período desejado, próxima ação, tags e histórico.

Funil inicial sugerido: Novo contato → Qualificação → Preparação da proposta → Proposta enviada → Negociação → Ganho ou Perdido. Os motivos de perda devem ser configuráveis.

Uma pessoa pode solicitar várias viagens ao longo do tempo. A etapa pertence à oportunidade, e não permanentemente ao cadastro da pessoa. O lead não deve precisar receber uma conta no app para entrar no CRM.

### 4.3 Tarefas

Tarefas devem ter responsável, vencimento, situação e vínculo com oportunidade, proposta, cliente ou viagem. Exemplos: retornar ao cliente, conferir emissão, solicitar documento e confirmar transfer.

Uma tarefa reagendada precisa preservar o histórico. Alertas de vencimento devem funcionar mesmo com o navegador fechado, utilizando execução no servidor.

### 4.4 Propostas

Editor por serviços: aéreo, hospedagem, transfer, seguro, passeios e outros. Acrescentar apresentação, inclusões, exclusões, condições, validade, opções e valores por pessoa ou grupo.

Manter versões: a proposta enviada não deve mudar silenciosamente quando o consultor edita um novo orçamento. Compartilhar por link controlado e PDF. A aceitação deve identificar a versão aceita.

Converter uma proposta aprovada em venda e viagem, reaproveitando cliente, passageiros e serviços. Visualização de proposta e aceite são eventos diferentes.

### 4.5 Viajantes

Separar contato comercial, comprador, passageiro e conta de acesso. Uma pessoa pode exercer vários desses papéis.

Exemplo: uma mãe compra para três familiares; uma empresa contrata para funcionários. A viagem precisa permitir passageiros sem login, além de usuários autorizados a consultar apenas os documentos adequados ao seu vínculo.

### 4.6 Viagens

Aproveitar a base existente e organizar a ficha em Resumo, Passageiros, Serviços, Roteiro, Documentos, Tarefas e Histórico. Valores e movimentações ficam acessíveis conforme a permissão.

Incluir checklist de prontidão antes do embarque: emissão, hotel confirmado, seguro, transfer, vouchers e orientações. Mostrar claramente o que está pendente e quem resolve.

Voos, hotéis e transfers múltiplos devem evoluir para serviços separados. A estrutura atual tem campos singulares para várias dessas informações; isso limita viagens com várias cidades e reservas.

### 4.7 Vendas

Registrar o fechamento comercial, itens, responsáveis e vínculos com proposta e viagem. Preservar os valores e condições acordados na versão aceita.

O andamento da viagem, a situação da venda e a situação do pagamento devem ser independentes. Uma viagem confirmada pode ter parcelas em aberto; uma venda ganha pode ainda exigir providências operacionais.

### 4.8 Financeiro

Primeiro escopo sugerido: contas a receber e a pagar por venda, vencimentos, baixas, pagamentos parciais, comprovantes, reembolsos e comissões.

Prever moeda, valor em centavos ou representação decimal apropriada e taxa de conversão registrada quando necessária. Separar valor vendido, valor recebido, custo e comissão. Margem prevista e resultado realizado precisam de definições diferentes.

Integrações bancárias, cobrança e conciliação ficam para uma fase posterior, conforme o processo real da agência e os provedores escolhidos. Isso é desenho de software operacional, sem substituir o sistema contábil.

### 4.9 Fornecedores

Cadastro por tipo, contatos, destinos atendidos e serviços fornecidos. Relacionar cada reserva a seu fornecedor e permitir avaliar sua execução no pós-venda.

Começar com cadastro e vínculo manual. Conectores externos devem ser priorizados pelos fornecedores que mais geram trabalho repetitivo na Casa Forte.

### 4.10 Contratos

Modelos configuráveis, preenchimento com os dados da venda e armazenamento da versão enviada. Associar documentos e estados de envio, aceite ou assinatura.

O conteúdo dos modelos deve vir da operação e de sua revisão apropriada. Uma assinatura integrada depende de provedor e requisitos definidos; upload de arquivo e assinatura eletrônica são capacidades distintas.

### 4.11 Pós-venda

Pesquisa após o retorno, registro de ocorrências, avaliação dos serviços, próxima oportunidade de contato e tratamento das reclamações com responsável e prazo.

Usar preferências e histórico para sugerir recompra, preservando as preferências de comunicação do cliente. Campanhas devem ficar separadas de avisos operacionais da viagem.

### 4.12 Grupos de viagens

Viagem com participantes, responsável pelo grupo, quartos, serviços compartilhados, documentos individuais e observações por pessoa. Para saídas próprias, acrescentar controle de vagas e reservas.

O modelo atual de uma viagem com um único clientId exige evolução antes de oferecer grupos com acesso individual. Somente adicionar uma lista na interface não resolve a autorização.

### 4.13 Biblioteca

Catálogo reutilizável de destinos, hotéis, passeios, restaurantes, orientações e modelos de roteiro. Permitir duplicar e adaptar o conteúdo ao cliente.

Dados reutilizáveis precisam ser separados dos dados privados de cada viagem. Atualizar uma dica geral não deve modificar retroativamente uma proposta já aceita.

### 4.14 Relatórios

Começar por dados disponíveis: embarques por período, viagens por consultor, documentos pendentes e tarefas vencidas. Acrescentar conversão por origem, tempo até fechamento e razões de perda após implementar o comercial.

Todo relatório deve declarar período, filtros e definição das métricas. Não usar contagem de viagens confirmadas como substituto de receita.

### 4.15 Configurações e integrações

Esta é a tela efetivamente observada. Ela reúne identidade da agência, contatos, cores, textos e uma prévia do app. Também exibe atalhos para acessos, integrações, parceiros, tags, motivos, campanhas, WhatsApp e webhooks.

Adaptação recomendada: dividir a configuração do Casa Forte em Agência e marca; Equipe e acessos; Comercial; Comunicação; Documentos e modelos; Integrações. A prévia deve mostrar o efeito das mudanças antes de publicar.

## 5. O que aproveitar especificamente da tela enviada

| Elemento observado | Aplicação no Casa Forte |
| --- | --- |
| Logo e cores | Identidade da agência aplicada ao portal e ao app a partir de uma configuração comum |
| Nome, identificação empresarial e contatos | Perfil institucional centralizado; evitar dados divergentes entre telas |
| Prévia do app | Pré-visualizar e publicar configurações, com versão e possibilidade de restaurar a anterior |
| Texto de apresentação do itinerário | Modelo com variáveis, como nome do cliente e destino |
| Texto da pesquisa de satisfação | Modelos de pós-venda vinculados ao momento de envio |
| Tags e motivos | Listas controladas para segmentação e razões de perda/cancelamento |
| Atalhos de texto | Respostas reutilizáveis, com revisão antes do envio |
| Acessos | Usuários, papéis e permissões por módulo |
| Integrações e webhooks | Painel de conexão, último resultado e erros; segredos ficam no servidor |

A tela atual da referência apresenta muitas abas horizontais, texto pequeno e um formulário extenso. Para o Casa Forte, convém manter grupos menores de configurações, hierarquia visual mais clara e navegação adaptável ao celular. A prévia do app deve ser opcional em telas estreitas.

## 6. Melhorias para a experiência do viajante

A descrição pública do aplicativo da referência apresenta roteiro diário, documentos e utilidades de viagem. Para o Casa Forte, as prioridades propostas são:

1. Resumo do próximo compromisso, com horário local, endereço e acesso ao voucher.
2. Roteiro diário com deslocamentos, reservas e orientações.
3. Documentos organizados por viagem, serviço e passageiro.
4. Contato com o consultor responsável e canais de assistência.
5. Checklist antes da partida.
6. Download explícito de documentos para uso offline, com indicação da última atualização.
7. Avisos de mudança com fonte, horário de atualização e confirmação de leitura quando útil.

Clima, câmbio e sugestões automáticas são complementos posteriores. Requerem fontes, tratamento de indisponibilidade e indicação de atualização. Um gerador de roteiros deve deixar claras as sugestões que ainda dependem da conferência da equipe.

## 7. Fluxo integrado proposto

```mermaid
flowchart LR
    A[Contato] --> B[Oportunidade]
    B --> C[Proposta versionada]
    C --> D[Venda ganha]
    D --> E[Viagem e passageiros]
    E --> F[Serviços e documentos]
    F --> G[App do viajante]
    G --> H[Pós-venda]
    H --> B
    B -.-> T[Tarefas e histórico]
    E -.-> T
    D --> R[Recebimentos e repasses]
```

Exemplo: um contato pede Portugal para quatro pessoas. O consultor registra a oportunidade e prepara duas versões de proposta. A versão aceita gera a venda e a viagem com os quatro passageiros, serviços e tarefas. Os vouchers são liberados conforme a revisão. Depois do retorno, a equipe acompanha satisfação e nova oportunidade.

Uma mesma pessoa pode aparecer em diversas oportunidades sem duplicar seu cadastro. Uma proposta perdida não exige excluir a pessoa ou criar uma viagem cancelada artificialmente.

## 8. Estrutura técnica recomendada

### Entidades

| Entidade | Função |
| --- | --- |
| AgencySettings | Marca, contatos, configurações compartilhadas e versão publicada |
| Contact | Pessoa ou empresa com relacionamento comercial |
| User | Identidade autenticada e permissões; vínculo opcional ao contato |
| Opportunity | Interesse específico de compra, etapa, responsável e origem |
| Task / Activity | Próxima ação e histórico do atendimento |
| Proposal / ProposalVersion / ProposalItem | Orçamento e condições de cada versão |
| Sale | Fechamento e referência à proposta aceita |
| Trip / TripParticipant | Viagem, passageiros e usuários autorizados |
| BookingService | Reserva ou serviço com fornecedor, localizadores e datas |
| Supplier | Cadastro de fornecedor |
| Document | Arquivo com vínculo e regra de visibilidade |
| FinancialEntry / Settlement | Obrigações e respectivas baixas |
| Notification / DeliveryAttempt | Comunicação e resultado de cada tentativa |
| AuditEvent | Autor, data e ação executada |

### Decisões que antecedem novos módulos

- **Persistência:** mover configurações da agência do navegador para a API. Preferências pessoais, como filtros de tela, podem continuar locais.
- **Contatos e acesso:** permitir relacionamento comercial sem criação automática de usuário autenticado.
- **Participantes:** substituir a dependência exclusiva de um clientId por vínculos explícitos, mantendo compatibilidade com viagens existentes.
- **Permissões:** ampliar o controle no backend para vendas, operações e financeiro. Notas internas, custos e comissões precisam de visibilidade própria.
- **Localização:** manter nome legível e dados estruturados de cidade, país e coordenadas; considerar identificação do provedor e fuso IANA por local.
- **Horários:** HH:mm é útil para exibição, mas alertas de viagens internacionais exigem data, local e fuso. Não interpretar todos os horários pelo relógio do servidor.
- **Consistência:** a conversão de proposta deve impedir duplicação em duplo clique ou repetição de requisição e registrar a versão de origem.
- **Automação:** tarefas e notificações precisam de execução persistente no servidor, tentativas controladas e histórico de falhas.
- **Dados:** o armazenamento local em JSON atende à base atual. Antes de ampliar concorrência e movimentos financeiros, avaliar migração para banco com transações, consultas e cópia de segurança verificável.
- **Arquitetura:** consolidar qual pilha será a principal. A existência de código AWS não garante que todos os recursos estejam disponíveis na API local.
- **Integrações:** escolher conectores por volume real de uso; implementar autenticação no servidor, controle de repetição e rastreabilidade.

### Pontos do código usados na comparação

- `web/src/pages/admin/SettingsPage.tsx`: configurações locais do navegador.
- `web/src/pages/admin/DashboardPage.tsx`: indicadores atuais de viagens e clientes.
- `web/src/pages/admin/ClientsPage.tsx` e `ClientProfileFields.tsx`: ficha e perfil do cliente.
- `web/src/types.ts`: viagem com clientId e diversos serviços representados por campos singulares.
- `web/src/pages/admin/TripRouteFields.tsx`: editor de trechos.
- `web/src/services/geocoding.ts`: busca de locais e cidades.
- `web/src/utils/browserActions.ts`: abertura de WhatsApp por link e contatos definidos no código.
- `web/src/pages/client/ItineraryBuilderPage.tsx`: construção de roteiro e conteúdo por destino.
- `backend/itinerary-service/src/local-server.ts`: persistência e rotas da pilha local.
- `backend/itinerary-service/src/integrations/flightAware.ts`: código de integração de status de voo.
- `docs/roles-and-permissions.md`: regras atuais por papel.

## 9. Sequência de implementação

As prioridades abaixo são relativas. Esforço não representa prazo fechado: depende da validação do processo comercial, dados e integrações.

| Etapa | Entrega | Valor esperado | Esforço relativo | Critério de conclusão |
| --- | --- | --- | --- | --- |
| A — Fundação | Configurações no servidor, contatos separados de usuários e regras de acesso | Consistência entre equipe, web e app | Médio | Mudança de contato institucional aparece nos canais previstos; um lead pode existir sem login |
| B — Comercial | Oportunidades, funil, tarefas, tags e razões de perda | Organização do atendimento e dos retornos | Médio/alto | Cada oportunidade tem responsável, etapa e próxima ação; histórico preservado |
| C — Propostas | Editor, versões, compartilhamento e conversão | Menos recadastro e fechamento rastreável | Alto | Proposta aceita gera registros uma única vez e mantém condições originais |
| D — Operação | Participantes, serviços múltiplos, checklist e biblioteca | Controle de viagens com várias pessoas e reservas | Alto | Cada passageiro acessa apenas o autorizado; pendências possuem responsável |
| E — Gestão | Financeiro inicial e indicadores comerciais | Controle de vencimentos e acompanhamento de resultados | Alto | Baixas parciais, cancelamentos e totais possuem conciliação interna e histórico |
| F — Relacionamento contínuo | Pós-venda e notificações persistentes | Melhor acompanhamento após fechamento | Médio/alto | Pesquisa e tarefas aparecem no momento previsto; falhas de envio são visíveis |
| G — Integrações | Atendimento WhatsApp e fornecedores prioritários | Redução de trabalho repetitivo | Alto/variável | Fluxo real validado com o provedor e registros sem duplicação |

É possível iniciar o funil e as tarefas enquanto a fundação é consolidada, desde que os novos registros já usem os vínculos corretos. A próxima entrega funcional recomendada é a ficha de oportunidade com próxima ação, seguida do quadro do funil.

## 10. Navegação sugerida

Organizar o menu por trabalho realizado:

- **Visão geral:** início e indicadores.
- **Comercial:** oportunidades, propostas, clientes e tarefas.
- **Operação:** viagens, passageiros, fornecedores e biblioteca.
- **Gestão:** vendas, financeiro, contratos e relatórios.
- **Relacionamento:** atendimento e pós-venda.
- **Administração:** equipe e configurações.

Somente exibir os módulos implementados e permitidos ao usuário. Dentro de uma viagem, mostrar os vínculos com venda, tarefas e documentos para reduzir a troca de telas.

## 11. Inspeção complementar da referência

Para concluir a análise das telas autenticadas, observar os fluxos abaixo sem salvar alterações na conta:

| Tela ou fluxo | O que verificar |
| --- | --- |
| Relacionamento | Etapas, campos, responsável, origem, filtros e histórico |
| Tarefas | Vencimentos, responsáveis, repetição, reagendamento e alertas |
| Proposta | Estrutura de itens, valores, versões, validade e compartilhamento |
| Aceite/conversão | Registros gerados e tratamento de alterações posteriores |
| Viajantes | Comprador, acompanhantes, documentos e vínculo de acesso |
| Viagem | Serviços, roteiro diário, participantes e publicação no app |
| Vendas/financeiro | Valores previstos, baixas, comissões, cancelamentos e reembolsos |
| Fornecedores | Cadastros, reservas e conectores efetivamente usados pela agência |
| Contratos | Modelos, geração, anexos e estados de aceite/assinatura |
| Pós-venda | Pesquisa, ocorrências, segmentação e novas oportunidades |
| Grupos | Participantes, quartos, serviços e privacidade individual |
| Biblioteca | Reutilização de conteúdo e efeito de alterações em viagens existentes |
| Relatórios | Definições, filtros, exportação e vínculo com registros de origem |
| Configurações | Permissões, prévia/publicação da marca, textos e integrações |

Permanecem a confirmar também as práticas da Casa Forte: quem prepara propostas, quem confere documentos, quem recebe pagamentos, se já existe outro financeiro e quais fornecedores concentram as reservas. Essas respostas ajustam o escopo de cada etapa, sem impedir o início do comercial.
