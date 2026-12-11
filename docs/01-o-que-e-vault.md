# 01 · O que é Vault?

## Objetivo

Entender por que guardar uma senha num gerenciador de segredos é diferente de colocá-la no código, num arquivo `.env` compartilhado ou num log de CI.

## Conceitos

Imagine que uma equipe troca a senha do banco de staging. Se ela foi copiada para vários lugares, é difícil saber quem ainda usa a senha antiga, quem a leu e quais acessos revogar. Com o Vault, aplicações e pessoas se autenticam, recebem um token e pedem acesso a uma API que aplica políticas. O Vault também pode emitir credenciais temporárias e prestar serviços de criptografia.

| Conceito | O que significa na demo |
| --- | --- |
| Storage backend | Onde o Vault persiste seu estado. Usamos o Raft integrado, em nó único; isso não dá tolerância a falhas. |
| Barreira criptográfica | Camada que criptografa o que o Vault grava no storage. Ter o volume Raft não basta para ler os valores em claro. |
| Seal / unseal | Lacrado, o Vault não consegue abrir a barreira. Deslacrar restaura o acesso à chave que permite abri-la. Isso não autentica um usuário. |
| Auth method | Como se comprova a identidade: `userpass` para pessoas e `approle` para máquinas neste laboratório. |
| Token | Credencial portadora emitida após o login; quem a obtém pode usar suas permissões até que expire ou seja revogada. |
| Policy | Regras que autorizam capacidades (ler, listar, escrever etc.) por caminho da API. |
| Secrets engine | Módulo montado num prefixo: `secret/` guarda valores versionados e `transit/` cifra dados sem guardar o texto enviado. |
| Lease | Concessão com duração para um segredo dinâmico, por exemplo um login temporário de banco. Tokens também têm TTL; versões de um valor KV estático não são leases dinâmicas. |
| Audit | Dispositivos de auditoria registram requisições e respostas para investigação; campos sensíveis são tipicamente protegidos por HMAC. A demo não habilita um dispositivo de auditoria. |

## Comandos

Depois de subir o laboratório no [passo 02](02-subindo-e-deslacrando.md), confirme que a API está pronta. Estes comandos não precisam de token:

```bash
export VAULT_ADDR=http://127.0.0.1:8200
vault status -format=json | jq -c '{initialized,sealed,storage_type}'
curl -fsS "$VAULT_ADDR/v1/sys/health" | jq -c '{initialized,sealed,version}'
```

## Saída esperada

Capturada no Vault nativo com Raft, primeiro pela CLI e depois por HTTP:

```text
{"initialized":true,"sealed":false,"storage_type":"raft"}
{"initialized":true,"sealed":false,"version":"2.2.2"}
```

## Por que isso importa

Centralizar o controle facilita limitar acesso e trocar credenciais, mas o Vault não impede que uma aplicação vaze o segredo que recebeu. Não o imprima em logs. Na demo, os logins são públicos, o storage é local e a API não usa TLS; não coloque dados reais nela.

## Recap / Próximo passo

O storage guarda o estado criptografado, o unseal abre a barreira e tokens com policies controlam cada operação. Siga para [02 · Subindo e deslacrando](02-subindo-e-deslacrando.md).
