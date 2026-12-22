# Experiência do cliente no mobile

Revisão de 21/12/2026 do aplicativo React Native/Expo para iOS e Android.
A área do cliente mantém a identidade da agência publicada no CRM.

## Organização das telas

- **Início:** viagem selecionada, destino, período, situação, duração, resumo de hospedagem ou embarque, documentos e seis atalhos. Durante uma viagem, a hospedagem tem prioridade quando disponível; o histórico não anuncia um embarque futuro.
- **Seleção:** uma janela mostra todas as viagens, com foto, destino, período, situação e indicação da escolha atual. A escolha atualiza documentos, reservas, roteiro e preparativos.
- **Viagens:** filtros de atuais/próximas e histórico, com contadores. O filtro é preservado ao abrir os detalhes e voltar.
- **Detalhes:** identificação compacta da viagem e abas Serviços, Roteiro, Preparativos e Documentos. Voltar recupera a tela anterior, incluindo a aba aberta.
- **Serviços:** reservas publicadas têm prioridade; dados antigos não são repetidos quando há uma publicação correspondente. Bagagens, assentos, quartos e assistência aparecem como informações complementares. Localizadores são selecionáveis.
- **Roteiro:** programação por dia, horários, trechos e lugares sugeridos. O Maps depende de coordenadas válidas.
- **Documentos:** PDFs disponíveis da viagem selecionada, busca por nome/tipo e nomes completos. Categorias ausentes não geram pendências artificiais.
- **Preparativos:** avisos publicados, checklist com progresso, cópia offline e avaliação. A nota precisa ser escolhida pelo cliente; respostas enviadas mostram confirmação.
- **Perfil e atendimento:** conta, apresentação da agência, privacidade HTTPS e canais publicados. Sair pede confirmação e limpa as cópias offline.
- **Login:** área segura, formulário com largura limitada, teclado entre campos, bloqueio de envios repetidos e instruções do primeiro acesso.

O conteúdo respeita a área segura. A barra inferior ocupa seu próprio espaço.
Fontes ampliadas podem aumentar os controles; os atalhos passam para duas colunas.

## Carregamento e consistência

Reservas, roteiro, checklist e avaliação compartilham uma consulta por viagem.
Navegar entre telas reutiliza esse estado; atualizar faz uma nova consulta.
Alterações do checklist e da avaliação aparecem nas demais telas.

Respostas da viagem anterior são descartadas. Documentos são limpos imediatamente
ao trocar de viagem. Um download antigo não abre um arquivo na nova seleção.
A lista filtra documentos pendentes e arquivados mesmo que sejam devolvidos pela API.

Checklist, avaliação e salvamento impedem envios simultâneos. Conflitos de versão
atualizam os dados e pedem nova tentativa. Atualizar o início aguarda viagens e
documentos; voltar de uma consulta externa também permite atualizar os dados.

Falhas de permissão não usam cópias antigas. Em falhas de conexão, a cópia salva
do próprio usuário pode ser consultada com indicação. Ausências têm estados
vazios e erros têm controles de nova tentativa.

O modo Cognito mantém os campos da viagem e seus documentos. Experiência,
checklist, avaliação e salvamento completo dependem da pilha local.
As integrações externas continuam sendo uma etapa separada.

## Execução e verificação

Na pasta **mobile**:

```powershell
npm.cmd run typecheck
npm.cmd test
npx.cmd expo export --platform all --output-dir dist/client-review
```

Os testes cobrem prioridade, histórico, retorno, seleção removida/cancelada,
datas inválidas, partida/embarque, isolamento de documentos e reservas publicadas.
Exportar bundles verifica módulos e assets; não substitui executar o app.

O roteiro nativo automatizado usa exclusivamente a demonstração:

```powershell
node scripts/qa/mobile-client.mjs
```

Requer Node.js, emulador aberto com a demonstração e ADB em
`.tmp/android-tools/sdk/platform-tools/adb.exe`. Outros caminhos podem ser
informados por `MOBILE_ADB_PATH` e `MOBILE_DEVICE`. Capturas e hierarquias ficam
em `.tmp/android-tools/client-qa/`.

O roteiro parte do Início e reinicia somente a demonstração para repetir os dados
de checklist e avaliação. Percorre seleção, documentos de Paris/Lisboa, busca,
abertura de PDF, histórico e retorno, checklist, avaliação, salvamento offline,
atendimento, perfil, saída/reentrada, os quatro serviços, roteiro e fonte ampliada.
As alterações usam somente os dados fictícios.

Em 21/12/2026, TypeScript e 93 testes passaram. A conferência nativa Android
registrou as 21 etapas em capturas, incluindo fonte ampliada e seletor. Os bundles
de iOS/Android também foram exportados. A execução nativa iOS continua pendente.

Conferir também celular pequeno, tablet, fonte ampliada, nenhuma viagem,
erro de consulta, ausência de conexão após salvar e permissões revogadas.
iOS requer simulador/aparelho próprio: [guia iOS](../mobile/IOS_TESTING.md).

## Compatibilidade dos builds

A biblioteca de área segura exige novo build nativo em relação ao runtime anterior.
O runtime atual é `0.2.0` no Expo e no Android. Uma atualização OTA não instala
essa biblioteca nos APKs antigos. O perfil `client-tests` gera os artefatos com
dados fictícios: [Builds de teste](../mobile/TEST_BUILDS.md).
