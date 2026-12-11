# He4rt Vault Demo

[English](README.en.md)

Laboratório de HashiCorp Vault para a comunidade [He4rt Developers](https://heartdevs.com/). Use um cofre de demonstração em React para explorar autenticação, permissões, versões de segredos e criptografia. As operações da interface usam um Vault real, não mocks. O painel **Como isso funciona** mostra a requisição e o equivalente em curl e Vault CLI.

> **Apenas para aprendizado local.** As senhas são públicas, os dados são fictícios e o Vault da demo não usa TLS. Não exponha os serviços à rede nem guarde segredos reais. A [etapa 09](docs/09-indo-para-producao.md) descreve o que mudar para produção.

## Telas

| Login | Segredo e painel de requisições |
| --- | --- |
| ![Login com Userpass](docs/assets/screenshots/login.png) | ![Detalhe de um segredo com painel Como isso funciona](docs/assets/screenshots/secret-detail-panel.png) |

Mais telas: [lista de segredos](docs/assets/screenshots/secret-list.png), [histórico de versões](docs/assets/screenshots/version-history.png), [403](docs/assets/screenshots/403-policy.png), [Transit](docs/assets/screenshots/transit.png) e [gerador de senhas](docs/assets/screenshots/password-generator.png).

## Arquitetura da demo

```mermaid
flowchart LR
    Browser[Navegador: React] -->|/v1 na mesma origem| Proxy[NGINX :8080 ou proxy Vite :5173]
    Proxy -->|API HTTP| Vault[Vault :8200]
    Vault --> Raft[(Raft persistente)]
    Scripts[Scripts: init e unseal, bootstrap, seed] -->|Vault CLI| Vault
```

O navegador faz chamadas relativas a `/v1`; não precisa de CORS aberto. O Vault valida o token e aplica a policy. O token da demo fica em `sessionStorage` até sair ou a aba ser fechada; isso **não** protege contra XSS. Com `make dev`, o Raft é substituído por storage em memória.

## Início rápido

### Docker Compose (recomendado)

Na raiz do clone, com Docker + Compose v2, Bash, Make e `jq`:

```bash
make demo
```

Abra <http://127.0.0.1:8080>. O comando executa `make up`, `make init`, `make bootstrap` e `make seed`, nessa ordem. Não espere o Vault ficar healthy antes do `make init`: Raft inicialmente está lacrado ou ainda não foi inicializado. A CLI do host é opcional; os scripts podem usar a do container. `make down` preserva o volume; depois de subir novamente, execute `make init` para deslacrar.

### Nativo, sem Docker

Instale `vault` 2.2.2, Node.js 24 LTS com npm, Bash, Make e `jq`. Na raiz do clone:

```bash
make native
npm --prefix frontend ci
make web-dev
```

Abra a URL mostrada pelo Vite (normalmente <http://127.0.0.1:5173>). O Raft fica em `.vault-data/`. Para sair, pare o Vite com `Ctrl+C` e rode `make native-stop`.

### Atalho descartável (modo dev)

Com `vault` 2.2.2 ou Docker e as dependências locais do frontend:

```bash
make dev
npm --prefix frontend ci
make web-dev
```

Abra a URL mostrada pelo Vite. O Vault já inicia deslacrado e o root da automação é `root`; use as contas abaixo na interface. `make dev-stop` apaga o estado em memória. Esse modo não serve para demonstrar Shamir ou persistência.

Rode só um modo por vez: todos usam a porta `8200`. Compose e modo nativo têm storages independentes; guarde o `.vault/init.json` correspondente a cada storage em local privado antes de trocar de modo. Veja [subindo e deslacrando](docs/02-subindo-e-deslacrando.md) para mais detalhes.

### Contas fictícias

| Usuário | Senha de demonstração | Policy | Acesso |
| --- | --- | --- | --- |
| `alice` | `alice-he4rt` | `user` | Segredos da Alice, leitura dos compartilhados e uso do Transit |
| `bob` | `bob-he4rt` | `user` | Mesmo conjunto de permissões, mas no cofre pessoal do Bob |
| `viewer` | `viewer-he4rt` | `readonly` | Apenas leitura e listagem dos compartilhados; escrita retorna `403` |
| `admin` | `admin-he4rt` | `admin` | Gerencia KV e Transit da demo; não é o root |

Todos também recebem a policy `default`. O TTL inicial é de 1 hora, com máximo de 8 horas. `backend-demo` é uma [AppRole para máquinas](docs/03-auth-methods-e-tokens.md#approle-login-de-máquina), não uma conta da tela de login.

## Roteiro do workshop (40 min)

| Tempo | Ação | O que observar |
| --- | --- | --- |
| 0–6 min | Com a demo já preparada, reinicie o Vault Raft sem rodar `make init` (`docker compose restart vault web`, ou `make native-stop` e `infra/scripts/run-native.sh`). Atualize o login, rode `make status` e depois `make init`. | O app sinaliza **Vault lacrado**. Duas das três shares de Shamir deslacram o nó, sem apagar os dados. Clique **Tentar novamente**. |
| 6–11 min | Entre como Alice. Mostre entidade, policies, tempo restante e **Renovar**. | Userpass emite um token, não concede acesso por si só. **Sair** revoga o token. |
| 11–17 min | Compare **Meu cofre** como Alice e Bob, e **Compartilhados** com os dois. Mostre `{{identity.entity.name}}` em [`user.hcl`](infra/vault/policies/user.hcl). | A mesma policy isola os caminhos pessoais; os dois leem a mesma área compartilhada. |
| 17–22 min | Entre como `viewer`, leia **Wi-Fi da equipe**, depois tente gravar em **Novo segredo**. | O Vault devolve `403`. O cartão mostra caminho, capacidade negada e link para a policy. |
| 22–30 min | Volte para Alice, abra **GitHub** e o **Histórico de versões**. Veja a versão 1 e use **Restaurar como nova**. Se for demonstrar **Destruir**, use um segredo descartável. | Restaurar cria uma nova versão. Excluir é reversível; destruir não é. O título e o tipo estão em `custom_metadata`, separados dos dados. |
| 30–35 min | Abra **Transit**, cifre uma frase fictícia e decifre o resultado. | `vault:vN:…` indica a versão da chave. Base64 não cifra nada; o material da chave fica no Vault. |
| 35–40 min | Abra **Como isso funciona**, expanda a leitura KV ou a cifragem e clique **Ler no guia**. | Compare método, caminho, status, duração e exemplos com valores sensíveis ocultos. Relacione a requisição à policy aplicada no Vault. |

## Conceitos e guia

1. [O que é Vault?](docs/01-o-que-e-vault.md) — cofre, engines e fronteiras de acesso.
2. [Subindo e deslacrando](docs/02-subindo-e-deslacrando.md) — Raft, init, seal e shares.
3. [Auth methods e tokens](docs/03-auth-methods-e-tokens.md) — Userpass, AppRole, renovação e revogação.
4. [Policies](docs/04-policies.md) — capacidades por caminho e templates da identidade.
5. [KV v2: segredos e versões](docs/05-kv-v2-segredos-e-versoes.md) — `data`, `metadata`, CAS e histórico.
6. [Transit](docs/06-transit.md) — criptografia como serviço, rotação e rewrap.
7. [Como o frontend fala com o Vault](docs/07-como-o-frontend-fala-com-o-vault.md) — proxy, sessão e registro de requisições.
8. [Adicionando um novo tipo de segredo](docs/08-adicionando-um-novo-tipo-de-segredo.md) — schema Zod, campos e registro de tipos.
9. [Indo para produção](docs/09-indo-para-producao.md) — BFF, TLS, HA, auditoria e recuperação.

Para adicionar um tipo, siga a [etapa 08](docs/08-adicionando-um-novo-tipo-de-segredo.md): registre o ID, o schema e os campos. No Vault, o payload fica versionado em `secret/data/...`; `type` e `title` ficam em `custom_metadata` de `secret/metadata/...`. Sem tipo, a UI usa `generic`.

## Estrutura

```text
.
├── Makefile                 # atalhos do laboratório
├── docker-compose.yml       # Vault Raft + NGINX
├── frontend/                # React, TypeScript, Vite e testes
│   ├── src/docs/            # links do painel e teste de âncoras
│   ├── src/secret-types/    # schemas e catálogo de tipos
│   ├── src/vault/           # cliente HTTP e exemplos sanitizados
│   └── e2e/                 # Playwright com Vault real
├── infra/                   # scripts, Vault HCL, imagem web e NGINX
├── docs/                    # guia pt-BR, tradução em en/ e screenshots
└── .github/workflows/       # CI
```

## Desenvolvimento

```bash
npm --prefix frontend ci
make lint                           # Biome (lint e formatação)
npm --prefix frontend run typecheck
make test                           # Vitest, cobertura e links dos guias
npm --prefix frontend run test:docs # só links dos guias
npm --prefix frontend run build
shellcheck -x infra/scripts/*.sh

docker compose config --quiet
(cd frontend && npx playwright install --with-deps chromium)
make e2e                             # Vault + Vite já rodando em :5173
BASE_URL=http://127.0.0.1:8080 make e2e # ou contra make demo
```

Se o Vite escolher outra porta, ajuste `BASE_URL`. Em Linux, se as dependências do Chromium já estiverem instaladas, use `npx playwright install chromium` sem `--with-deps`. Os links do painel apontam para `docs/` na branch `main` do GitHub por padrão; para um fork ou branch de revisão, use `VITE_DOCS_BASE_URL` ao iniciar o Vite ou ao compilar o frontend. Para atualizar as imagens com dados fictícios, rode `CAPTURE_SCREENSHOTS=1 make e2e` contra a demo populada (e ajuste `BASE_URL` se necessário).

`make help` lista os alvos. `make clean CONFIRM=1` remove **todo** o estado local e o volume da demo, inclusive o arquivo de init.

## Licença

[MIT](LICENSE) · Copyright © 2026 João Lanjoni.
