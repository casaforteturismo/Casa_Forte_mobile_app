# Builds para testes de interface

O perfil EAS `client-tests` gera os dois artefatos com o mesmo código:

- Android: APK instalável em aparelho e emulador.
- iOS: `.app` de simulador em arquivo `.tar.gz`, para Mac ou serviço de simulador
  no navegador. Esse arquivo não instala em iPhone físico.

O modo de demonstração está habilitado somente nesse perfil. Ele abre diretamente
a área do cliente com três viagens fictícias, incluindo uma em andamento, uma
futura e uma concluída. Há reservas de exemplo, roteiro, checklist, avaliação e
dois PDFs fictícios gerados no dispositivo. É possível sair e entrar novamente
pelo botão **Entrar na demonstração**. As alterações do checklist e da avaliação
duram até reiniciar o aplicativo.

Não é necessário configurar API, e-mail ou senha para esse teste de interface.
O adaptador da demonstração atende somente dados locais e recusa rotas desconhecidas;
nenhuma ação modifica o CRM. O atendimento mostra uma explicação sem abrir conversa.
As cópias offline podem ser salvas na aba **Preparativos**. O teste das integrações
reais continua exigindo um build conectado à API HTTPS.

## Gerar os arquivos

Com Node/npm e uma conta Expo com acesso ao projeto, na pasta `mobile`:

```powershell
npx.cmd eas-cli@latest login --browser
npm.cmd run build:tests
```

No ambiente desta preparação, foi instalado um Node portátil e o EAS CLI em
`.tmp/mobile-build-tools`, sem alterar o Node do sistema. A partir da raiz do
repositório, o atalho abaixo usa essas ferramentas quando presentes, ou `npx`
quando não estiverem:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\mobile-eas.ps1 login --browser
powershell -ExecutionPolicy Bypass -File .\scripts\mobile-eas.ps1 build --platform all --profile client-tests
```

O build usa o ambiente `preview` do EAS e o canal `client-tests`, separado dos canais
de produção. Não publica na loja nem envia automaticamente para TestFlight.

## Instalar e conferir

Baixar os artefatos nos links entregues pelo EAS ao concluir cada build.

1. Android: abrir o APK no aparelho, permitir a instalação por esse aplicativo de
   origem e abrir Casa Forte Travel.
2. Mac: descompactar o `.tar.gz` do iOS e arrastar o `.app` para o simulador aberto.
   Alternativamente, usar `xcrun simctl install booted /caminho/CasaForte.app`.
3. Navegador: enviar o arquivo de simulador para o serviço escolhido, conforme o
   [guia iOS](IOS_TESTING.md). O serviço pode exigir conta e cota próprias.
4. Confirmar o aviso **MODO DE TESTES**, alternar as três viagens e seguir o
   [roteiro visual](../docs/mobile-client-experience.md).

A exportação em `dist` é um bundle JavaScript; ela não substitui APK ou `.app`
compilado. Não há binário instalável até o EAS concluir o build nativo.
