# iOS: build e testes a partir do Windows

Para a entrega em TestFlight/App Store, consulte a [preparacao de deploy iOS](IOS_RELEASE.md),
que complementa os testes de simulador descritos abaixo.

O aplicativo existente usa React Native/Expo e tem identificador iOS
`br.com.casaforteturismo.travel`. O APK e o Android Studio servem para Android.
Para executar a versao iOS sem Mac ou iPhone, gere um build de simulador no EAS
Build e abra esse artefato em um simulador na nuvem pelo navegador.

## Caminhos disponiveis

| Caminho | Requisitos | Resultado |
| --- | --- | --- |
| Verificacao local | Windows e Node.js | TypeScript, testes de logica e bundle JS/assets iOS |
| EAS Build + Appetize | Contas Expo e Appetize, cota disponivel e API HTTPS | App iOS nativo no simulador pelo navegador |
| EAS Build + Expo Simulators | Conta Expo com plano pago e API HTTPS | Simulador remoto com controles e evidencias |
| TestFlight, futuramente | Apple Developer, App Store Connect e iPhone de teste | Distribuicao para testes em aparelho |

Em 07/12/2026, o [Expo Free](https://expo.dev/pricing) inclui ate 15 builds iOS
na cota gratuita, com fila de baixa prioridade. O [Appetize Free](https://appetize.io/pricing) informa 30 minutos
por mes e limite de 3 minutos por sessao. O [Expo Simulators](https://docs.expo.dev/eas/simulators/reference/usage-and-billing/)
exige plano pago. Confira as cotas e os termos das contas antes de iniciar builds
ou sessoes. O build de simulador nao exige assinatura nem conta Apple Developer.

## 1. Verificar o projeto localmente

Na pasta `mobile`:

```powershell
npm.cmd ci
npm.cmd run check:ios
```

`check:ios` executa `typecheck`, `test` e `export:ios`, nessa ordem. A exportacao
grava JS/assets em `mobile/dist/ios`, ignorado pelo Git. Esse diretorio nao e um
`.app` ou `.ipa` instalavel e nao pode ser enviado ao Appetize como aplicativo.
O CI tambem exporta o bundle iOS, sem usar conta Expo ou Apple.

Os testes Vitest usam Node e mocks, inclusive para SecureStore e autenticacao.
Eles nao comprovam layout, teclado, Keychain, abertura de PDF ou execucao nativa.

## 2. Preparar a API usada pelo simulador

O simulador remoto precisa de uma URL HTTPS acessivel pela internet e de usuarios
de teste com dados ficticios. `localhost`, `127.0.0.1`, `10.0.2.2` e o IP privado
deste Windows nao apontam para a API a partir da nuvem.

O backend deste projeto escuta em `127.0.0.1`. A disponibilizacao da API deve
seguir o proxy TLS descrito no [README principal](../README.md), mantendo o bind
local. Configure `LOCAL_PUBLIC_BASE_URL` no backend com a URL HTTPS do proxy:
ela tambem e usada para gerar os links de download dos PDFs. O servidor e o proxy
precisam estar ativos durante o teste. Este guia nao publica nem expoe o servidor.

No painel do projeto em expo.dev, configure no ambiente **preview**:

| Variavel | Valor |
| --- | --- |
| `EXPO_PUBLIC_AUTH_PROVIDER` | `local` para o backend local deste repositorio |
| `EXPO_PUBLIC_API_BASE_URL` | URL HTTPS real da API de testes |
| `EXPO_PUBLIC_SUPPORT_WHATSAPP_PHONE` | Opcional: numero de suporte com codigo do pais |

Para Cognito, use `cognito` e configure tambem `EXPO_PUBLIC_AWS_REGION`,
`EXPO_PUBLIC_COGNITO_USER_POOL_ID` e `EXPO_PUBLIC_COGNITO_USER_POOL_CLIENT_ID`.
As variaveis `EXPO_PUBLIC_*` entram no aplicativo: nao use senhas ou tokens nelas.
Use visibilidade plain text para esses valores publicos.

Definir `$env:EXPO_PUBLIC_API_BASE_URL` apenas no PowerShell nao configura o
ambiente do build remoto. O perfil `ios-simulator` seleciona explicitamente
**preview** no EAS. Sem a URL, o app usa `127.0.0.1` e o login remoto falha.
Se mudar a URL depois, gere outro build para testar o novo valor.

## 3. Gerar o aplicativo de simulador

Entre em uma conta com acesso ao projeto Expo ja vinculado em `app.json`:

```powershell
cd D:\Casa_Forte\mobile
npx.cmd eas-cli@latest login
npm.cmd run build:ios:simulator
```

Esse comando envia o codigo mobile ao EAS e consome a cota de builds da conta.
O arquivo `.easignore` na raiz limita o envio ao pacote mobile e exclui dados
locais, dependencias, logs e `.env`. Nao e necessario fazer commit/push ou
publicar na App Store para gerar esse build.

O perfil `ios-simulator` gera uma versao Release com JavaScript embutido, sem
depender de Expo Go, Metro ou `expo-dev-client`. Ele usa um canal de atualizacoes
proprio, `ios-simulator`, para nao receber atualizacoes dos canais Android
`preview` ou `production`. Para uma rodada reproduzivel, nao publique OTA nesse
canal durante os testes.

Ao terminar, anote o ID do build e baixe o arquivo `.tar.gz` contendo o `.app`
na pagina do build. Se o CLI oferecer instalar em simulador local, recuse no
Windows: o Xcode e o simulador local exigem macOS.

### Alternativa sem plano Expo pago: Appetize

1. Entre na sua conta Appetize e confira a cota gratuita disponivel.
2. Envie o `.tar.gz` do build iOS de simulador e abra o app pelo navegador.
3. Execute o [roteiro de QA](../docs/qa/ios-test-plan.md), separando os cenarios
   em sessoes curtas conforme o limite do plano.
4. Registre o build, o modelo/iOS escolhido, os resultados e as evidencias.
5. Encerre a sessao ao terminar para preservar a cota.

O Appetize aceita [`.app` de simulador compactado](https://docs.appetize.io/platform/app-management/uploading-apps/ios).
Um APK ou `.ipa` de TestFlight nao serve para esse caminho. O envio disponibiliza
o binario ao provedor; confira as opcoes de acesso antes de compartilhar o link.

### Opcional: Expo Simulators, se houver plano pago

```powershell
npm.cmd run simulator:ios:availability
npm.cmd run simulator:ios:start -- --build-id ID_DO_BUILD_IOS
```

Substitua `ID_DO_BUILD_IOS` pelo ID do build `ios-simulator` concluido. Abra a URL
de preview exibida no terminal. O script limita a sessao a 30 minutos e a
inatividade a 10 minutos; `--no-force` evita substituir uma sessao registrada.

Ao terminar:

```powershell
npm.cmd run simulator:ios:stop
```

Fechar o terminal nao encerra uma sessao iniciada com `--non-interactive`.
O arquivo `.env.eas-simulator` contem dados da sessao e ja e ignorado pelo Git
e pelo EAS. Os comandos de simulador sao experimentais; por isso os scripts
usam o EAS CLI mais recente.

## 4. Validar o comportamento iOS

Siga o [roteiro de QA iOS](../docs/qa/ios-test-plan.md): login, sessao,
viagens, documentos, PDFs, links externos, falhas de rede, teclado, areas seguras
e perfis de acesso. Inclua iPhone e iPad porque `supportsTablet` esta habilitado.

Build concluido comprova compilacao. Aprovacao funcional exige abrir o app e
executar os cenarios. Simulador nao substitui a rodada final em iPhone real,
especialmente para comportamento de outros apps e desempenho do aparelho.

## 5. Preparar TestFlight no futuro

O perfil `production-ios` usa distribuicao `store`, ambiente **production** e
incremento automatico do numero do build. Configure nesse ambiente a API HTTPS
correta e tenha acesso ao Apple Developer/App Store Connect antes de executar:

```powershell
npm.cmd run build:ios:testflight
```

O comando gera o build para aparelho; nao envia automaticamente ao TestFlight.
O perfil agora usa o canal exclusivo `production-ios`, Xcode 26 e validacao
obrigatoria da API HTTPS e da politica de privacidade. Configure tambem
`EXPO_PUBLIC_PRIVACY_POLICY_URL` no ambiente **production**. O runtime iOS usa
fingerprint para vincular atualizacoes ao codigo nativo compativel.
O envio ao App Store Connect e a disponibilizacao aos testadores sao etapas
posteriores. Esse artefato nao roda nos simuladores acima. Mudancas nativas
exigem novo binario e revisao de `runtimeVersion` antes de publicar OTA.

## Referencias

- [Build de simulador com EAS](https://docs.expo.dev/build-reference/simulators/)
- [Simulador Expo a partir do Windows](https://docs.expo.dev/eas/simulators/how-to/work-without-a-mac/)
- [Variaveis de ambiente nos builds EAS](https://docs.expo.dev/eas/environment-variables/usage/)
- [Arquivos enviados ao EAS](https://docs.expo.dev/build-reference/easignore/)
