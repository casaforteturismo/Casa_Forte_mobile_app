# Plano de testes do app iOS

Plano preparado em 07/12/2026 a partir do código do app. **Execução nativa pendente:** este documento não registra testes realizados em iPhone, iPad ou simulador iOS.

O ambiente disponível é Windows, sem iPhone ou Mac. A preparação do build e o acesso ao simulador remoto estão descritos em [Testes iOS](../../mobile/IOS_TESTING.md). Este roteiro usa o perfil `ios-simulator`, com app independente do Metro.

## Preparação da rodada

- Identificar o build instalado, a versão do iOS, o modelo simulado e o provedor de autenticação utilizado (`local` ou `cognito`).
- Usar API de testes acessível por HTTPS pelo simulador remoto. O endereço `127.0.0.1` do simulador não aponta para o Windows que hospeda a API.
- Separar contas fictícias: cliente A com duas viagens diferentes, cliente B com uma viagem, cliente sem viagens, administrador e vendedor. Manter senhas e tokens fora deste documento e das capturas.
- Preparar uma viagem com dados de aéreo, hotel, transfer, destinos do roteiro e PDF liberado; outra sem documentos e com alguns dados de serviço ausentes.
- Para testar convites de clientes, cadastrar as contas pelo painel web em ambiente isolado com caixa de e-mail de testes ou captura SMTP. Validar a ativação no portal e na opção `Primeiro acesso` do app.
- Executar primeiro em um iPhone simulado. Repetir layout e navegação em iPad, pois `supportsTablet` está habilitado em `mobile/app.json`.

## Roteiro manual

Os resultados abaixo são critérios esperados. Preencher o resultado observado na rodada; não considerar a existência do código como aprovação do cenário.

| ID | Passos | Resultado esperado |
| --- | --- | --- |
| IOS-01 | Instalar e abrir o app sem sessão salva. | A tela de login aparece, sem crash, tela vazia ou carregamento permanente. |
| IOS-02 | Deixar os campos vazios; preencher apenas e-mail; depois apenas senha. | O botão `Entrar` permanece desabilitado até ambos estarem preenchidos. |
| IOS-03 | Preencher senha; tocar em `Mostrar senha` e `Ocultar senha`; abrir o teclado e rolar a tela. | A visibilidade alterna sem apagar o texto; campos e botão continuam acessíveis com o teclado aberto. |
| IOS-04 | Informar conta fictícia e senha incorreta; tocar em `Entrar`; corrigir os dados. | A falha é apresentada em português, o carregamento termina e uma nova tentativa fica disponível. |
| IOS-05 | Entrar com o cliente A. | Aparecem o dashboard e as opções `Início`, `Viagens`, `Documentos` e `Perfil`; não aparece o painel administrativo. |
| IOS-06 | Em `Viagens`, abrir cada uma das duas viagens; consultar seus detalhes e retornar. | Título, destino, período e dados de serviços correspondem à viagem selecionada. Viagens do cliente B não aparecem. |
| IOS-07 | Na viagem preenchida, abrir `Aéreo`, `Hotel`, `Transfer` e `Roteiro`; retornar em cada tela. | Os dados cadastrados são legíveis, a seleção da viagem é preservada e o botão de voltar retorna à tela principal anterior. `Roteiro` mostra os destinos turísticos da viagem. |
| IOS-08 | Abrir uma viagem com dados incompletos e depois entrar com o cliente sem viagens. | Há mensagens apropriadas para dados ausentes/ausência de viagens; o app continua navegável. |
| IOS-09 | Selecionar a viagem com PDF; abrir `Documentos` e tocar no documento liberado. | O PDF abre no visualizador ou navegador disponível; o estado `Abrindo…` termina. Ao retornar, o app continua utilizável. |
| IOS-10 | Selecionar a viagem sem PDFs e consultar `Documentos`. | Aparece `Nenhum documento disponível`; categorias de documentos ainda não enviados não oferecem download inexistente. |
| IOS-11 | No ambiente de testes, fazer o endpoint de criação da URL de download retornar erro ou impedir essa requisição; tentar abrir o documento. | O app apresenta erro e encerra o estado de abertura; uma tentativa posterior continua possível. Registrar como a falha foi provocada. Um erro HTTP posterior ao abrir a URL pode aparecer apenas no navegador. |
| IOS-12 | Abrir atendimento pelo login e, após entrar, pela tela `Atendimento` ou pelo `Perfil`. | O link de atendimento abre, ou aparece mensagem de impossibilidade de abertura. No simulador sem WhatsApp, registrar o fallback observado; não marcar integração com o aplicativo WhatsApp como validada. Não enviar mensagem. |
| IOS-13 | Abrir um destino em `Roteiro` e tocar na ação de mapa. | O mapa abre com o destino correto, ou há mensagem controlada de falha; o retorno ao app funciona. |
| IOS-14 | Na infraestrutura de testes, simular indisponibilidade da API antes de login e durante atualização de viagens/documentos; restaurar acesso e tentar novamente. | Erro legível, sem crash ou carregamento permanente; nova tentativa recupera os dados. Não é exigida navegação offline, que não é uma funcionalidade documentada. |
| IOS-15 | Com sessão válida, encerrar e abrir novamente o app. | O usuário volta autenticado com o perfil correto. Registrar se a sessão foi restaurada e se a API respondeu. |
| IOS-16 | No `Perfil`, tocar em `Sair da conta`; encerrar e abrir novamente o app. | O login reaparece e os dados da sessão anterior não ficam acessíveis. |
| IOS-17 | Após sair do cliente A, entrar com o cliente B e consultar viagens/documentos. | Somente dados do cliente B são exibidos; não permanecem viagens ou PDFs do cliente A. |
| IOS-18 | Tentar entrar com uma conta de administrador válida. | O login é recusado com orientação para usar o painel web; nenhuma tela administrativa é aberta. |
| IOS-19 | Tentar entrar com uma conta de vendedor válida. | O login é recusado com orientação para usar o painel web; nenhuma carteira ou dado interno é carregado. |
| IOS-20 | Em ambiente isolado, atualizar uma instalação antiga que tenha sessão de administrador ou vendedor; reabrir o app. | A sessão interna é removida do dispositivo e o login reaparece. Somente uma conta de cliente pode acessar a experiência do viajante. |
| IOS-21 | Se usar Cognito, tentar entrar com contas nos grupos `CLIENT` + `ADMIN` e `CLIENT` + `SELLER`. | As duas contas são recusadas; somente perfis de cliente sem papéis internos entram no mobile. Marcar como não aplicável quando a autenticação for local. |
| IOS-22 | Se Cognito estiver configurado, usar conta com TOTP; informar código incompleto, incorreto e correto. | Código incompleto não habilita confirmação; código incorreto produz erro; código válido conclui login. Caso a rodada use apenas autenticação local, marcar como não aplicável. |
| IOS-23 | Rolar telas longas para baixo e para cima; alternar abas; verificar iPhone e iPad em retrato. | A barra inferior reaparece ao retornar ao topo/trocar de tela; conteúdo, botões e textos não ficam sob recortes ou indicador inferior. |
| IOS-24 | Aumentar o tamanho de texto e inspecionar foco/leitura com os recursos de acessibilidade disponíveis no ambiente. | Campos e ações permanecem compreensíveis e utilizáveis. Registrar quais recursos foram efetivamente testados; inspeção visual não comprova funcionamento com VoiceOver. |

## Evidências e limites

| Verificação | O que pode demonstrar | O que permanece pendente |
| --- | --- | --- |
| TypeScript | Consistência dos tipos e imports analisados pelo compilador. | Renderização, compilação nativa e comportamento iOS. |
| Vitest em Node | Lógica e contratos exercitados pelos testes existentes, como autenticação, chamadas de API, documentos e formatação. | Integração real com Cognito, rede, Keychain e componentes React Native; serviços são simulados nos testes. |
| Exportação Expo para iOS | Resolução de módulos, JS e assets destinados ao iOS. | Compilação Xcode, instalação e execução do app. |
| Build para simulador | Compilação do artefato para o simulador, quando o build concluir. | Instalação, inicialização e uso; um build concluído não aprova o roteiro manual. |
| Execução em simulador remoto | Comportamento observado nos modelos/versões e condições registrados. | Instalação em aparelho, desempenho real, integração com apps ausentes do simulador e distribuição TestFlight/App Store. |

O plano deriva principalmente de `mobile/src/application/App.tsx`, `mobile/src/features/auth/LoginScreen.tsx`, `mobile/src/features/auth/AuthProvider.tsx` e `mobile/src/services/auth/authService.ts`. O app Android/iOS é exclusivo para clientes; administração e vendas ficam no painel web. A configuração de testes existente está em `mobile/vitest.config.ts` e executa arquivos `src/**/*.test.ts` em Node.

Os rótulos acessíveis atuais incluem `E-mail`, `Senha`, `Entrar`, `Confirmar código`, as quatro opções da navegação inferior, `Voltar à tela anterior` e ações `Abrir documento …`/`Abrir viagem …`. Eles ajudam a localizar os controles. Este plano não adiciona nem declara execução de testes automatizados de interface.

## Verificações locais realizadas em 07/12/2026

Executadas em `D:\Casa_Forte\mobile`, no Windows:

| Comando ou verificação | Resultado observado |
| --- | --- |
| `npm.cmd test` | Aprovado: 11 arquivos, 53 testes. |
| `npm.cmd run typecheck` | Aprovado, sem erros TypeScript. |
| `.\node_modules\.bin\expo.cmd export --platform ios --output-dir dist/ios` | Aprovado: 1.307 módulos, 22 assets e bundle Hermes em `dist/ios`. |
| Regras de `.easignore` com o pacote `ignore` já instalado | Aprovadas: 10 caminhos excluídos e 8 arquivos necessários incluídos. |

O Vitest emitiu aviso sobre o futuro carregador nativo de configuração do Vite;
a exportação exibiu avisos de `NO_COLOR`/`FORCE_COLOR`. Ambos terminaram com
código de saída zero. Nenhum build nativo remoto ou teste de tela iOS foi
executado. O usuário dispõe de Windows/Android Studio/APK, sem Mac, iPhone ou
plano pago Expo; a URL HTTPS da API de testes ainda não foi informada.

## Registro de execução nativa

Estado inicial de todos os cenários: **não executado**. Uma aprovação deve corresponder a uma observação registrada, não à exportação do bundle ou à passagem dos testes unitários.

| Campo | Valor da rodada |
| --- | --- |
| Data e responsável | Pendente |
| Identificação do build / versão do app | Pendente |
| Ambiente: simulador remoto, Mac ou aparelho | Pendente |
| Modelo e versão do iOS | Pendente |
| API de testes e provedor de autenticação | Pendente; não registrar credenciais |
| Instalação e abertura do app | Pendente |
| Resultado geral | Execução nativa pendente |

Usar uma linha por cenário executado. Resultados possíveis: aprovado, falhou, bloqueado ou não aplicável; explicar bloqueios e casos não aplicáveis.

| Cenário | Resultado | Observado / evidência sem dados pessoais | Defeito ou pendência |
| --- | --- | --- | --- |
| A preencher | Não executado | Nenhuma evidência nativa registrada | Iniciar rodada no ambiente iOS |

Para cada defeito, registrar build, modelo/versão do iOS, dados fictícios usados, passos mínimos, resultado esperado e observado. A rodada mínima de cliente abrange IOS-01 a IOS-17 e IOS-23; os demais cenários dependem dos perfis e recursos que serão usados na entrega.
