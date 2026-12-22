# Implementação das etapas do Casa Forte

Escopo autorizado: todas as etapas internas da análise. Em 18/12/2026, o usuário definiu que as conexões com provedores externos ficam para o final.

- [x] B: contatos, oportunidades, funil e tarefas com carteira e histórico.
- [x] A: configurações compartilhadas, publicação de marca/atendimento e manutenção dos contatos.
- [x] C: propostas por serviços, versões, compartilhamento, aceite e conversão sem duplicação.
- [x] D: passageiros e grupos, serviços múltiplos, roteiro publicado, checklist, documentos por participante e biblioteca.
- [x] E: vendas, contas a receber/pagar, parcelamento, baixas parciais, estornos, cancelamentos, contratos e relatórios.
- [x] F: pós-venda, pesquisas, notificações e rotinas persistentes no servidor.
- [x] Web/app: apresentação dos dados publicados, atendimento centralizado e acesso do passageiro, com salvamento offline explícito.
- [x] Validação: testes de domínio/API, fluxos no navegador, telas pequenas e atualização da prévia.
- [ ] G: configuração e validação dos provedores externos — ao final, conforme instrução do usuário.

Resultado da validação: 136 testes do backend, 45 do web e 64 do mobile aprovados; builds do backend/web, verificação de tipos mobile e exportação iOS concluídos. O fluxo completo no navegador validou proposta, aceite, conversão, operação, PDF privado, recarga offline, financeiro, contrato, pesquisa, CSV e publicação de configurações. A prévia local foi atualizada com dados fictícios para exploração dos módulos.

O guia operacional e os limites da entrega estão em [Gestão completa](gestao-completa.md). A implementação dos novos endpoints é da pilha local; não houve deploy AWS nem conexão com os provedores externos. Os contratos oferecem confirmação de leitura; assinatura eletrônica depende do provedor da etapa G. Não houve teste em aparelho físico.
