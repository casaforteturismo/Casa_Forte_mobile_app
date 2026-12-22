# Preparacao para TestFlight e App Store

Esta etapa prepara o app existente para uma primeira entrega iOS. O banco Neon
esta conectado ao backend Node; o aplicativo continua usando a API HTTP e nao
recebe credenciais do PostgreSQL.

O aplicativo Android e iOS e exclusivo para clientes (`CLIENT`). A navegacao
inclui somente a experiencia do viajante. Contas `ADMIN`, `SELLER` e contas
Cognito que combinem esses grupos com `CLIENT` usam o painel web e sao
recusadas no mobile, inclusive ao restaurar sessoes de versoes anteriores.

## Situacao atual

| Item | Situacao |
| --- | --- |
| Bundle identifier | `br.com.casaforteturismo.travel` |
| Versao inicial | `0.1.0`, build inicial `1`, com incremento no EAS |
| Perfil de build | `production-ios`, Release para aparelho, distribuicao store |
| SDK / imagem | Expo SDK 54, Xcode 26.0 explicitamente selecionado |
| Atualizacoes iOS | Canal exclusivo `production-ios`, runtime por fingerprint |
| Privacidade | Manifesto de APIs nativas e link publico no login/perfil preparados |
| API publica HTTPS | Pendente; informado pelo responsavel |
| Apple Developer / App Store Connect | Pendentes; informado pelo responsavel |
| Acesso ao projeto Expo | A conta logada `joaos32` nao tem permissao de leitura no projeto vinculado |
| Build nativo / rodada em iPhone | Pendentes |

O `check:ios:release` valida os valores publicos e a configuracao dinamica Expo
recusa builds de loja sem API HTTPS/politica de privacidade ou em modo demo.
Essa verificacao nao comprova que os enderecos estao online nem a aprovacao Apple.

Validacao local realizada nesta preparacao: TypeScript aprovado, 130 testes
aprovados e exportacao do bundle iOS concluida. A introspeccao Expo confirmou
o identificador, o build number, o runtime por fingerprint e a declaracao de
criptografia no Info.plist. O preflight de producao sinalizou corretamente as
duas URLs ainda ausentes. Nenhuma compilacao Xcode ou execucao nativa foi
realizada no Windows.

## 1. Disponibilizar a API

O Neon armazena dados; a API ainda precisa rodar em um servidor acessivel ao
iPhone. Publique a API Node e o portal com dominio HTTPS e configure no backend
`DATABASE_URL`, `LOCAL_PUBLIC_BASE_URL` e o SMTP para convites/ativacao.
O servidor atual escuta em loopback e deve ficar atras de proxy TLS, conforme
o README principal. `LOCAL_PUBLIC_BASE_URL` deve gerar URLs publicas tambem
para upload e download dos PDFs.

Nao use `localhost`, `127.0.0.1`, `10.0.2.2`, IP da rede interna ou endereco
PostgreSQL como API no app de loja. Nao envie `.env` do backend ou
`.env.bootstrap` para Expo, iOS ou repositorio.

Teste `/health`, login, ativacao de cliente e upload/download de PDF usando
a URL publica antes de gerar um build conectado.

## 2. Liberar o projeto Expo e configurar o ambiente

O projeto vinculado tem ID `df5d087e-1f7c-4257-89a4-9ca3975cc552`.
Entre com uma conta autorizada ou solicite acesso ao proprietario. A troca do
vinculo precisa considerar os aplicativos Android e as atualizacoes existentes;
nao execute `eas init --force` para contornar a permissao.

Os comandos EAS podem ser executados a partir da raiz pelo atalho ja existente:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/mobile-eas.ps1 login --browser
powershell -ExecutionPolicy Bypass -File scripts/mobile-eas.ps1 project:info
```

Configure no ambiente **production** do projeto Expo, com visibilidade
**plain text**, os valores reais:

| Variavel | Valor |
| --- | --- |
| `EXPO_PUBLIC_API_BASE_URL` | Origem HTTPS publica da API Node |
| `EXPO_PUBLIC_PRIVACY_POLICY_URL` | Pagina HTTPS publicada da politica de privacidade |
| `EXPO_PUBLIC_SUPPORT_WHATSAPP_PHONE` | Numero oficial com pais/DDD, quando usado |
| `EXPO_PUBLIC_APP_ENV` | `production-ios`, para validar tambem a configuracao das atualizacoes iOS |

O perfil define `EXPO_PUBLIC_AUTH_PROVIDER=local` e
`EXPO_PUBLIC_DEMO_MODE=false`. `local` e o nome do provedor de autenticacao da
API Node; ele funciona com a API hospedada em HTTPS e os dados no Neon.

Para conferir os valores locais, copie `mobile/.env.example` para `.env` e
preencha as URLs, ou use variaveis da sessao. Depois execute em `mobile`:

```powershell
npm.cmd run check:ios:release
npm.cmd run check:ios
```

A configuracao `.env` local nao cadastra variaveis no EAS. O build remoto usa
o ambiente **production** selecionado no perfil. Nao substitua as URLs faltantes
por exemplos para liberar o build.

## 3. Preparar a conta Apple e os dados da loja

Com acesso ao Apple Developer e ao App Store Connect, registre o aplicativo
com o bundle identifier existente e configure a equipe/certificados no EAS.
Anote o App Store Connect App ID para informar na submissao ou adicionar ao
perfil `submit.production-ios.ios.ascAppId` quando ele existir.

Prepare o nome/descricao, contato de suporte, URL de privacidade, classificacao
etaria, capturas iPhone/iPad e informacoes de privacidade de dados. O manifesto
tecnico nao substitui as declaracoes de dados enviados para a API no
App Store Connect. O app esta configurado sem rastreamento publicitario e com
uso de criptografia padrao/isenta; reavalie essas declaracoes se adicionar SDKs
de rastreamento ou funcionalidades criptograficas.

Revise tambem a exclusao de conta: o app oferece primeiro acesso por convite,
mas ainda nao possui um fluxo de exclusao. Antes da revisao da loja, defina e
implemente o fluxo aplicavel com as regras de retencao da agencia. Um botao
que apenas abre o atendimento nao comprova atendimento a esse requisito.

Prepare uma conta de revisao com dados ficticios e todos os acessos necessarios,
com perfil `CLIENT` para testar a experiencia do viajante.

## 4. Build e TestFlight

Depois de resolver as pendencias, em `mobile`:

```powershell
npm.cmd run build:ios:testflight
```

Esse comando envia o codigo mobile ao EAS e utiliza a cota de builds. Quando
o build terminar, confira versao, build number e ambiente. O versionamento
permanece local neste projeto: preserve o incremento de `ios.buildNumber`
feito pelo EAS antes de repetir um build.

Envie o build exato pelo ID, evitando selecionar um artefato antigo:

```powershell
npm.cmd run submit:ios:testflight -- --id ID_DO_BUILD_IOS
```

O envio ao App Store Connect permite a etapa TestFlight. A distribuicao publica
na App Store e outra etapa, com metadados e revisao Apple. Os comandos acima
foram preparados, mas nenhum build/submissao foi iniciado nesta etapa.

Siga [QA iOS](../docs/qa/ios-test-plan.md) no iPhone e iPad: login, primeiro
acesso, sessao, politica de privacidade antes/depois do login, PDFs,
compartilhamento, Maps/WhatsApp, modo offline, teclado e areas seguras.
Registre modelo, iOS, build e evidencias observadas. Exportar JavaScript no
Windows nao compila o `.ipa` nem valida o comportamento nativo.

## Atualizacoes depois da primeira entrega

```powershell
npm.cmd run update:ios:production -- --message "Descricao da atualizacao"
```

O npm executa primeiro `preupdate:ios:production`, que valida a configuracao
com as variaveis reais do ambiente EAS **production**, antes de publicar.
Seu destino e somente iOS no canal `production-ios`. Mudancas no codigo nativo
alteram o fingerprint e exigem um novo binario compativel.

## Referencias

- [Requisitos de SDK da Apple](https://developer.apple.com/support/upcoming-requirements/)
- [Imagens de build EAS](https://docs.expo.dev/build-reference/infrastructure/)
- [Envio iOS com EAS Submit](https://docs.expo.dev/submit/ios/)
- [Manifestos de privacidade](https://docs.expo.dev/guides/apple-privacy/)
- [Privacidade de dados na App Store](https://developer.apple.com/app-store/app-privacy-details/)
- [Exclusao de conta na Apple](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion)
