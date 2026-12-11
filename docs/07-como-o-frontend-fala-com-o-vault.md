# 07 — Como o frontend fala com o Vault

**Objetivo:** seguir uma chamada do navegador até o Vault, entender a sessão do laboratório e reproduzir a chamada pelo terminal. Use apenas as contas e os segredos fictícios deste repositório.

## Cliente HTTP e proxy

Com o Vault deslacrado, configurado e populado conforme o [passo 02](02-subindo-e-deslacrando.md), reuse o Vite do início rápido se ele já estiver rodando neste checkout. Caso contrário, parta da raiz:

```sh
npm --prefix frontend ci
make web-dev
```

Em outro terminal, ajuste `web_url` para a URL **exibida pelo Vite** e confirme o caminho completo pelo proxy:

```sh
web_url=http://127.0.0.1:5173
curl --fail --silent "$web_url/v1/sys/seal-status" | jq '{sealed, version}'
```

Saída de uma execução local:

```json
{
  "sealed": false,
  "version": "2.2.2"
}
```

O navegador sempre chama caminhos relativos: **navegador → `/v1/…` na mesma origem → proxy → Vault**. O proxy de desenvolvimento do Vite encaminha **toda a API do Vault** pelo prefixo `/v1`. Não há allowlist: ele depende do loopback e da autorização do Vault para operações autenticadas. Não exponha o Vite à rede. O destino padrão é `http://127.0.0.1:8200`. Para apontar a um Vault de teste já configurado em outra porta, pare o Vite com **Ctrl+C** e, na raiz, rode `VAULT_ADDR=http://127.0.0.1:8210 make web-dev`.

**Só no Compose**, o NGINX aceita `localhost` e `127.0.0.1`; encaminha apenas métodos e rotas usadas pela UI (userpass, operações do próprio token, KV, Transit e aleatoriedade) mais `/v1/sys/health` para prontidão. Chamadas a init/unseal e outros endpoints fora da allowlist retornam `404` no proxy. Use o Vault diretamente em `:8200` para as operações de CLI e HTTP dos guias. O NGINX também limita o corpo a 1 MiB e usa CSP e `X-Frame-Options: DENY` para impedir que a página seja embutida. Nenhum modo exige CORS aberto; a allowlist não substitui a autorização no Vault.

O cliente tipado fica em [`frontend/src/vault/client.ts`](../frontend/src/vault/client.ts). Ele tem uma função por operação, envia `X-Vault-Token` nas chamadas autenticadas e impede redirecionamentos do fetch. No KV v2, lista pastas com `GET …/metadata/?list=true`, equivalente a `LIST` no Vault; o `GET` também funciona no proxy HTTP do Node. A árvore lê **metadados** para achar título e tipo, e só solicita os **dados** de um segredo quando você o abre. Uma versão excluída pode devolver `404` com metadados: o app mostra o estado em vez de confundir a versão com um caminho inexistente.

## Sessão e armazenamento do token

1. Abra a URL exibida pelo Vite e entre com `alice` / `alice-he4rt` (somente no laboratório). O app faz `POST /v1/auth/userpass/login/alice` e depois `GET /v1/auth/token/lookup-self`.
2. Confira **Entidade: alice**, **Policies: default, user** e o TTL regressivo. O Vault devolve o ID da entidade e `meta.username`; no bootstrap deste laboratório, o nome da entidade é igual ao do usuário. O botão **Renovar** usa `renew-self` e atualiza o prazo com a duração devolvida pelo Vault, sujeita ao TTL máximo.
3. Recarregue a aba: o app confirma o token de novo com `lookup-self`. **Sair** remove a sessão local imediatamente e tenta `revoke-self` em segundo plano. Se houver falha de rede, não presuma que o token foi revogado no servidor. Em um `403` autenticado o cliente consulta `lookup-self`: um token revogado ou expirado exige novo login, em vez de sugerir uma correção de policy.

Para verificar a mesma identidade pela CLI, informe a senha da conta demo quando a CLI pedir:

```sh
export VAULT_ADDR=http://127.0.0.1:8200
export VAULT_TOKEN
VAULT_TOKEN="$(vault login -no-store -method=userpass -token-only username=alice)"
vault token lookup -format=json |
  jq '{username: .data.meta.username, policies: .data.policies}'
vault token revoke -self
unset VAULT_TOKEN
```

Trecho real, sem expor o token:

```json
{
  "username": "alice",
  "policies": ["default", "user"]
}
```

**Por que importa:** a memória do React é descartada ao recarregar. O `sessionStorage` mantém o token na mesma sessão da aba, sem deixá-lo em `localStorage`; não o torna seguro contra XSS. Qualquer JavaScript que rode na mesma origem pode lê-lo. Os valores carregados dos segredos não são persistidos no armazenamento do navegador. Mascarar e ocultar após cerca de 15 segundos protege contra exposição na tela, não contra código malicioso. O feedback de cópia expira; limpe manualmente sua área de transferência, que pode ter histórico ou sincronização.

## Painel de requisições

Abra **Como isso funciona**, clique em **GitHub** na árvore e expanda `GET /v1/secret/data/users/alice/personal/github`. A chamada bem-sucedida retorna `200`; o tempo varia. O painel mostra método, caminho, corpo, status e duração, mais exemplos equivalentes de curl e Vault CLI e o link para o guia. O [hook de requisições](../frontend/src/vault/use-vault-requests.ts) mantém em memória até 200 requisições da sessão atual. Ao sair, expirar ou iniciar outra sessão, fecha o painel, limpa o histórico e descarta respostas atrasadas. Em tela estreita o painel é modal: **Esc** fecha e devolve o foco ao botão. O [sanitizador](../frontend/src/vault/log.ts) oculta senhas, chaves de campos KV e seus valores, metadados customizados e entradas Transit. Respostas e cabeçalhos não são registrados. Os exemplos usam `$VAULT_TOKEN`, nunca o valor real. Como os caminhos aparecem, não use informação confidencial em nomes de caminhos.

![Detalhe de um segredo com o painel HTTP aberto](assets/screenshots/secret-detail-panel.png)

- Entre como `viewer` / `viewer-he4rt` e tente criar um segredo em `e2e/denied`. O cartão `403` informa a capability `create` e o caminho. Com um token de **viewer** no terminal, o comando abaixo devolveu:

  ```sh
  vault token capabilities secret/data/users/viewer/e2e/denied
  ```

  ```text
  deny
  ```

- `503` com Vault lacrado e falhas de conexão aparecem separadamente. No login, **Tentar novamente** refaz a consulta de estado. Veja [Deslacrando](02-subindo-e-deslacrando.md) e [Policies](04-policies.md).
- No gerador, o navegador usa `crypto.getRandomValues`. **Gerar via Vault** usa bytes de `sys/tools/random/64`, mas a seleção da senha ainda é feita localmente. Bytes fora do maior múltiplo do tamanho do alfabeto abaixo de ou igual a 256 são rejeitados, evitando viés no módulo. Os conjuntos marcados definem os caracteres permitidos; não há garantia de que todos apareçam.
- Em **Transit**, o texto UTF-8 vira Base64 antes de ir ao endpoint de criptografia. Base64 é codificação, não criptografia. A cifra devolvida começa com `vault:vN:` (`N` é a versão da chave; `v1` só antes da primeira rotação) e os bytes retornados na descriptografia voltam a texto UTF-8. Veja [Transit](06-transit.md).

## Verificação local

Com o Vite em execução e o Vault 2.2.2 inicializado com os dados demo, rode da raiz:

```sh
make lint
npm --prefix frontend run typecheck
make test
npm --prefix frontend run test:docs
npm --prefix frontend run build
make policy-test
```

Os links de **Ler no guia** apontam para `main/docs/` no GitHub por padrão. Para conferir uma branch publicada antes do merge, pare o Vite com **Ctrl+C** e, da raiz, rode:

```sh
VITE_DOCS_BASE_URL=https://github.com/lanjoni/vault-demo-he4rt/blob/feat/vault-demo/docs/ make web-dev
```

Substitua `feat/vault-demo` pela branch desejada. Para recompilar o Compose com a mesma URL, passe `VITE_DOCS_BASE_URL` a `make demo` ou `make web`. `npm --prefix frontend run test:docs` valida os arquivos e âncoras **locais**, não o conteúdo da branch remota.

Prepare o Chromium **antes** de rodar e2e. Se as bibliotecas do sistema já estiverem instaladas, basta `(cd frontend && npx playwright install chromium)`. Com sudo, use `(cd frontend && npx playwright install --with-deps chromium)`. No Ubuntu 24.04+ amd64 sem sudo, a partir da raiz:

```sh
(cd frontend && npx playwright install --only-shell chromium)
bash infra/scripts/playwright-libs.sh
```

O helper extrai NSS, NSPR e ALSA sem instalar pacotes no host. Se faltarem outras bibliotecas, use `ldd` no executável headless para identificar os pacotes correspondentes; os nomes e o diretório podem mudar em outras distribuições.

Na raiz, use **um** dos comandos abaixo, ajustando `BASE_URL` para o endereço exibido pelo Vite. Sem sudo, use a linha com `LD_LIBRARY_PATH` ou copie o `export` impresso pelo helper; uma atribuição antes de um comando não persiste para os seguintes.

```sh
BASE_URL=http://127.0.0.1:5173 make e2e
LD_LIBRARY_PATH="$HOME/.local/pw-libs/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" \
  BASE_URL=http://127.0.0.1:5173 make e2e
```

O e2e usa o Vault real: confere versões concorrentes, preservação de metadados, sessão e painel, cartões `403`, Transit e gerador. Para refazer as imagens, acrescente `CAPTURE_SCREENSHOTS=1` ao comando escolhido. Elas são gravadas em [`docs/assets/screenshots/`](assets/screenshots/): [login](assets/screenshots/login.png), [lista](assets/screenshots/secret-list.png), [histórico](assets/screenshots/version-history.png), [403 ao gravar](assets/screenshots/403-policy.png), [403 ao abrir por caminho](assets/screenshots/403-open-by-path.png), [Transit](assets/screenshots/transit.png) e [gerador](assets/screenshots/password-generator.png), além do painel acima.

## Produção: use um BFF

O proxy do demo resolve a origem HTTP; **não** é uma fronteira de autorização e não impede que JavaScript acesse o token. Em produção, coloque um *backend for frontend* (BFF) entre navegador e Vault, em vez de publicar o Vault ou só encaminhar `/v1/`. O BFF deve autenticar a pessoa, aplicar autorização por operação/caminho, manter as credenciais Vault no servidor e retornar apenas o necessário. Use TLS, uma sessão web curta (por exemplo cookie `HttpOnly`, `Secure`, `SameSite` com proteção CSRF) e tokens Vault com privilégio mínimo. Não registre tokens nem payloads. O navegador ainda pode ver os segredos entregues a ele; não envie os que só o backend precisa usar. Veja a configuração completa recomendada em [09 — Indo para produção](09-indo-para-producao.md).

## Recap / Próximo passo

Você acompanhou uma chamada e viu a diferença entre proxy, autenticação e policy. Siga para [08 — Adicionando um novo tipo de segredo](08-adicionando-um-novo-tipo-de-segredo.md).
