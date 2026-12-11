# 07 — Como o frontend fala com o Vault

**Objetivo:** seguir uma chamada do navegador até o Vault, entender a sessão do laboratório e reproduzir a chamada pelo terminal. Use apenas as contas e os segredos fictícios deste repositório.

## Cliente HTTP e proxy

Com o Vault deslacrado, configurado e populado conforme o [passo 02](02-subindo-e-deslacrando.md), rode em um terminal:

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Em outro terminal, confirme o caminho completo, passando pelo proxy:

```sh
curl --fail --silent http://127.0.0.1:5173/v1/sys/seal-status |
  jq '{sealed, version}'
```

Saída de uma execução local:

```json
{
  "sealed": false,
  "version": "2.2.2"
}
```

O navegador sempre chama caminhos relativos: **navegador → `/v1/…` na mesma origem → proxy → Vault**. No Vite, o destino é `VAULT_ADDR` (padrão `http://127.0.0.1:8200`); para mudar, use, por exemplo, `VAULT_ADDR=http://127.0.0.1:8210 npm run dev -- --host 127.0.0.1` com um Vault de teste já configurado nessa porta. No Compose, quem encaminha `/v1/` é o nginx. Nenhum dos dois exige abrir CORS no Vault.

O cliente tipado fica em [`frontend/src/vault/client.ts`](../frontend/src/vault/client.ts). Ele tem uma função por operação, envia `X-Vault-Token` nas chamadas autenticadas e impede redirecionamentos do fetch. No KV v2, lista pastas com `GET …/metadata/?list=true`, equivalente a `LIST` no Vault; o `GET` também funciona no proxy HTTP do Node. A árvore lê **metadados** para achar título e tipo, e só solicita os **dados** de um segredo quando você o abre. Uma versão excluída pode devolver `404` com metadados: o app mostra o estado em vez de confundir a versão com um caminho inexistente.

## Sessão e armazenamento do token

1. Abra [http://127.0.0.1:5173](http://127.0.0.1:5173) e entre com `alice` / `alice-he4rt` (somente no laboratório). O app faz `POST /v1/auth/userpass/login/alice` e depois `GET /v1/auth/token/lookup-self`.
2. Confira **Entidade: alice**, **Policies: default, user** e o TTL regressivo. O Vault devolve o ID da entidade e `meta.username`; no bootstrap deste laboratório, o nome da entidade é igual ao do usuário. O botão **Renovar** usa `renew-self` e atualiza o prazo com a duração devolvida pelo Vault, sujeita ao TTL máximo.
3. Recarregue a aba: o app confirma o token de novo com `lookup-self`. **Sair** tenta `revoke-self` e remove a sessão local mesmo se a revogação falhar. Se houver falha de rede, não presuma que o token foi revogado no servidor.

Para verificar a mesma identidade pela CLI, informe a senha da conta demo quando a CLI pedir:

```sh
export VAULT_ADDR=http://127.0.0.1:8200
export VAULT_TOKEN
VAULT_TOKEN="$(vault login -method=userpass -token-only username=alice)"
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

Abra **Como isso funciona**, clique em **GitHub** na árvore e expanda `GET /v1/secret/data/users/alice/personal/github`. A chamada bem-sucedida retorna `200`; o tempo varia. O painel mostra método, caminho, corpo, status e duração, mais exemplos equivalentes de curl e Vault CLI e o link para o guia. O [hook de requisições](../frontend/src/vault/use-vault-requests.ts) mantém os registros em memória. O [sanitizador](../frontend/src/vault/log.ts) oculta senhas, chaves de campos KV e seus valores, metadados customizados e entradas Transit. Respostas e cabeçalhos não são registrados. Os exemplos usam `$VAULT_TOKEN`, nunca o valor real. Como os caminhos aparecem, não use informação confidencial em nomes de caminhos.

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
- Em **Transit**, o texto UTF-8 vira Base64 antes de ir ao endpoint de criptografia. Base64 é codificação, não criptografia. A cifra devolvida começa com `vault:v1:` para a chave de demonstração e os bytes retornados na descriptografia voltam a texto UTF-8. Veja [Transit](06-transit.md).

## Verificação local

Com o Vite em execução e o Vault 2.2.2 inicializado com os dados demo:

```sh
cd frontend
npm run lint
npm run typecheck
npm test
npm run test:docs
npm run build
npx playwright install chromium
BASE_URL=http://127.0.0.1:5173 npm run e2e
```

A suíte real exercitou criação, edição, restauração, exclusão, recuperação e destruição de versões, token self, um `403` de `viewer`, o round-trip do Transit e o gerador via Vault:

```text
Test Files  9 passed (9)
Tests       74 passed (74)
3 passed
```

Os links de **Ler no guia** abrem a seção correspondente do Markdown no GitHub. `npm run test:docs` valida todos os caminhos e âncoras, inclusive acentos. O NGINX da demo limita o corpo a 1 MiB e restringe assets e conexões à mesma origem via CSP; isso não substitui a autorização do Vault.

Para refazer as imagens, rode `CAPTURE_SCREENSHOTS=1 npm run e2e`. Elas são gravadas em [`docs/assets/screenshots/`](assets/screenshots/): [login](assets/screenshots/login.png), [lista](assets/screenshots/secret-list.png), [histórico](assets/screenshots/version-history.png), [403](assets/screenshots/403-policy.png), [Transit](assets/screenshots/transit.png) e [gerador](assets/screenshots/password-generator.png), além do painel acima.

Na máquina Ubuntu amd64 sem sudo usada na verificação, o Chromium headless precisava de NSS, NSPR e ALSA. Com o navegador já baixado, extraímos só as bibliotecas para o usuário e executamos os testes assim:

```sh
debs="$(mktemp -d)"
(cd "$debs" && apt-get download libnss3 libnspr4 libasound2t64)
mkdir -p "$HOME/.local/pw-libs"
for deb in "$debs"/*.deb; do
  dpkg -x "$deb" "$HOME/.local/pw-libs"
done
LD_LIBRARY_PATH="$HOME/.local/pw-libs/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" \
  npm run e2e
```

Em outras distribuições os nomes dos pacotes ou o diretório podem mudar. Para baixar somente o navegador headless usado nesses testes, a alternativa é `npx playwright install --only-shell chromium`.

## Produção: use um BFF

O proxy do demo resolve a origem HTTP; **não** é uma fronteira de autorização e não impede que JavaScript acesse o token. Em produção, coloque um *backend for frontend* (BFF) entre navegador e Vault, em vez de publicar o Vault ou só encaminhar `/v1/`. O BFF deve autenticar a pessoa, aplicar autorização por operação/caminho, manter as credenciais Vault no servidor e retornar apenas o necessário. Use TLS, uma sessão web curta (por exemplo cookie `HttpOnly`, `Secure`, `SameSite` com proteção CSRF) e tokens Vault com privilégio mínimo. Não registre tokens nem payloads. O navegador ainda pode ver os segredos entregues a ele; não envie os que só o backend precisa usar. Veja a configuração completa recomendada em [09 — Indo para produção](09-indo-para-producao.md).

## Recap / Próximo passo

Você acompanhou uma chamada e viu a diferença entre proxy, autenticação e policy. Siga para [08 — Adicionando um novo tipo de segredo](08-adicionando-um-novo-tipo-de-segredo.md).
