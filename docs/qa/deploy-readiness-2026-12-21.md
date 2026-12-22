# QA de deploy — 21/12/2026

## Escopo e ambiente

O painel foi exercitado em Microsoft Edge com o frontend compilado e a API HTTP real. O Android foi exercitado no emulador Android por Expo Go, com o bundle do projeto e a mesma API. O modo de demonstração estava desligado. Os usuários, viagens e PDFs eram fictícios. A API de QA usou armazenamento temporário isolado, em loopback, e capturou os convites de `@example.test` em memória; nenhum e-mail externo foi enviado e o Neon de produção não recebeu dados do teste.

O app Android e iOS é exclusivo para `CLIENT`. Administração e vendas permanecem no painel web.

## Resultado observado

| Área | Resultado | Evidência |
| --- | --- | --- |
| Painel: login, convite, viagem e PDF | 5 casos passaram; PDF foi enviado por HTTP, liberado no painel e baixado com bytes íntegros | `.tmp/release-qa/browser-results.json`, `ADM-01.png` a `ADM-05.png` |
| Painel: CRM comercial | Contatos e oportunidades, agendamento, concorrência de edição, filtros, vendedor e viewport de 390 px passaram no Edge | `scripts/qa/crm-local.mjs`, `.tmp/crm-qa/contato-mobile.png` |
| Operação administrativa | Proposta, aceite, venda, serviços, financeiro, contrato, pós-venda, pesquisa, CSV e responsividade passaram no roteiro de navegador | `.tmp/crm-web/completion-office.mjs`, `.tmp/crm-web/office-overview.png` |
| Android emulador: API conectada | 5 casos passaram: ADMIN e SELLER recusados, primeiro acesso do CLIENT convidado, viagens do cliente e isolamento de PDF entre viagens | `.tmp/release-qa/android-results.json`, `AND-01.png` a `AND-05.png` |
| Android emulador: abertura do PDF | O PDF baixado pelo app abriu no visualizador Android e exibiu o conteúdo fictício esperado | `.tmp/release-qa/AND-06.png` |
| APK Android com bundle embutido | `:app:assembleDebug` gerou APK para ARM64 e x86_64; instalação limpa abriu a tela de login depois que Metro e API foram removidos do ADB. A correção de `Unable to load script` passou | `mobile/android/app/build/outputs/apk/debug/app-debug.apk`, `.tmp/release-qa/apk-offline.xml` |
| APK instalado: API e sessão | No build anterior de QA, login de Bruno, isolamento da viagem de Tóquio, saída e entrada de Marina, abertura do PDF no visualizador e restauração da sessão passaram. O build atual ainda não repetiu os fluxos de API porque o fixture temporário foi encerrado | `.tmp/release-qa/android-apk-emulator_5554.json`, `.tmp/release-qa/android-apk-resume-emulator_5554.json`, `APK-01.png` a `APK-05.png` |
| Testes de código | Backend: 166; web: 53; mobile: 130; TypeScript backend e mobile aprovados | `npm test` em `backend/itinerary-service`, `web` e `mobile`; `npm run typecheck` em backend e mobile |

O primeiro APK de debug não tinha bundle JavaScript; o emulador abriu porque usava o Metro encaminhado pelo ADB, enquanto um aparelho sem esse servidor mostrou “Unable to load script”. O arquivo [app/build.gradle](../../mobile/android/app/build.gradle) foi ajustado para empacotar JavaScript também na variante debug. O APK atualizado contém `assets/index.android.bundle` e abriu após instalação limpa com Metro removido. Esse teste confirma a inicialização, não o acesso à API.

O APK atualizado usa a URL local do fixture (`127.0.0.1:59300`) no bundle. O fixture foi encerrado no final da rodada, por isso o login conectado ainda precisa ser repetido com a API ligada e `adb reverse tcp:<porta> tcp:<porta>` configurado. Para uso no Android físico, o dispositivo também precisa alcançar o host e a API por USB/ADB ou rede local. Esse APK não é um binário de loja; ainda faltam validação no Android físico e build conectado à API pública HTTPS. O painel foi testado com dados de QA, sem alterar os dados reais no Neon.

Na abertura do PDF pelo APK, o Chrome pediu confirmação de download porque o mesmo arquivo já havia sido baixado durante o teste com Expo Go. O primeiro roteiro automatizado parou nesse aviso. O PDF foi aberto manualmente e o roteiro ajustado passou na repetição, junto com a restauração da sessão (`android-apk-resume-emulator_5554.json`).

Um detalhe visual apareceu na captura `APK-02.png`: a viagem de Tóquio usa a foto genérica atual, que mostra Lisboa. É necessário trocar a imagem genérica ou cadastrar uma imagem para Tóquio antes de usar essa viagem em material de apresentação.

Ao reiniciar o ADB durante a busca pelo aparelho físico, os encaminhamentos `adb reverse` foram removidos e a consulta de documentos mostrou erro de conexão. As portas 8081 e da API foram encaminhadas novamente; a consulta e a abertura do PDF passaram em seguida. Isso foi uma interrupção do ambiente local de QA.

## Ajustes feitos durante a rodada

- O filtro “Acompanhamento” do CRM recebeu um rótulo acessível para interação confiável por teclado e teste de navegador.
- O fixture de QA passou a remover `DATABASE_URL`, `DATABASE_DIRECT_URL` e `LOCAL_PUBLIC_BASE_URL` herdados antes de iniciar, garantindo armazenamento temporário.
- Foi criado `scripts/qa/release-browser.mjs` para reproduzir o fluxo painel → cliente → viagem → PDF, com evidências em `.tmp/release-qa`.
- Foi criado `scripts/qa/release-android.mjs` para reproduzir o fluxo conectado no emulador. O primeiro acesso altera o estado do usuário, então uma nova execução completa exige um novo fixture/convite.

## Pendências para liberar deploy

1. Publicar a API e o painel em HTTPS, com `DATABASE_URL` do Neon e `LOCAL_PUBLIC_BASE_URL` corretos. Repetir o fluxo conectado em ambiente de homologação antes de usar dados reais. A conexão com o Neon foi validada separadamente; esta rodada ponta a ponta usou o fixture isolado.
2. Configurar SMTP real e conferir recebimento do convite e ativação. Nesta rodada os e-mails foram capturados em memória.
3. Reiniciar fixture e recompilar o APK com a URL da API ativa; encaminhar API por ADB, repetir login, PDF e sessão no emulador e no Android físico. Depois publicar a API HTTPS e gerar o APK de distribuição. O ADB deste computador ainda detecta somente o emulador.
4. Obter acesso ao projeto EAS vinculado. A conta Expo atualmente autenticada não consegue ler esse projeto; não há build de loja gerado nesta rodada.
5. Para iOS: disponibilizar a API pública HTTPS, publicar a URL de privacidade, preparar Apple Developer/App Store Connect, implementar o fluxo de exclusão de conta aplicável e executar um build/TestFlight em iPhone. A exportação JavaScript não substitui o teste nativo.

Os itens 1 a 5 são bloqueios de publicação; os resultados locais acima não representam aprovação de um binário de loja nem de infraestrutura pública.
