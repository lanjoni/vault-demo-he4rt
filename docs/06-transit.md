# 06 · Transit

## Objetivo

Cifrar e decifrar dados com a chave `he4rt-demo` sem receber o material da chave, e migrar um ciphertext para uma nova versão com rewrap.

## Encrypt e decrypt como Alice

Transit é criptografia como serviço. O bootstrap cria `he4rt-demo` como `aes256-gcm96`. A aplicação envia o conteúdo codificado em Base64, recebe o ciphertext e o guarda onde quiser. Base64 só representa bytes como texto; **não** é criptografia. Ao decifrar, Vault devolve o plaintext codificado em Base64 e a aplicação o decodifica.

```bash
export VAULT_ADDR=http://127.0.0.1:8200
VAULT_TOKEN=$(vault login -no-store -token-only -method=userpass username=alice password=alice-he4rt)
export VAULT_TOKEN
plaintext=$(printf %s he4rt | base64)
ciphertext=$(vault write -field=ciphertext transit/encrypt/he4rt-demo "plaintext=$plaintext")
printf '%s:XXXX\n' "${ciphertext%:*}"
vault write -field=plaintext transit/decrypt/he4rt-demo "ciphertext=$ciphertext" | base64 -d
printf '\n'
```

Equivalente HTTP para encrypt/decrypt (gera outro ciphertext válido para o mesmo plaintext):

```bash
http_ciphertext=$(curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" --json "{\"plaintext\":\"$plaintext\"}" \
  "$VAULT_ADDR/v1/transit/encrypt/he4rt-demo" | jq -er '.data.ciphertext')
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" --json "{\"ciphertext\":\"$http_ciphertext\"}" \
  "$VAULT_ADDR/v1/transit/decrypt/he4rt-demo" | jq -er '.data.plaintext' | base64 -d
printf '\n'
```

Saída capturada na primeira versão da chave, com ciphertext e saída repetida abreviados:

```text
vault:v1:XXXX
he4rt
```

## Rotação e rewrap como admin

O admin pode ler, rotacionar e usar encrypt, decrypt e rewrap somente em `he4rt-demo`. Não pode mudar a configuração da chave nem acessar APIs de exportação ou backup.

Alice pode usar `encrypt` e `decrypt`, mas rotacionar a chave com o token dela retorna `403`. Troque para o admin da demo. Cada rotação cria uma versão de chave; novas cifragens usam a mais recente. Rewrap aceita um ciphertext antigo e devolve outro, cifrado com a versão atual, **sem devolver plaintext ao cliente que pediu o rewrap**.

```bash
vault token revoke -self
VAULT_TOKEN=$(vault login -no-store -token-only -method=userpass username=admin password=admin-he4rt)
export VAULT_TOKEN
vault write -force transit/keys/he4rt-demo/rotate
rewrapped=$(vault write -field=ciphertext transit/rewrap/he4rt-demo "ciphertext=$ciphertext")
printf '%s:XXXX\n' "${rewrapped%:*}"
```

Para rotacionar via HTTP, use o POST abaixo **no lugar** de `vault write -force .../rotate`, não além dele:

```bash
curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" --json '{}' \
  "$VAULT_ADDR/v1/transit/keys/he4rt-demo/rotate" | jq '.data.latest_version'
```

Equivalente HTTP para o rewrap, sem nova rotação:

```bash
rewrapped=$(curl -fsS -H "X-Vault-Token: $VAULT_TOKEN" --json "{\"ciphertext\":\"$ciphertext\"}" \
  "$VAULT_ADDR/v1/transit/rewrap/he4rt-demo" | jq -er '.data.ciphertext')
printf '%s:XXXX\n' "${rewrapped%:*}"
```

Volte para Alice e confirme que o novo ciphertext ainda representa os mesmos dados:

```bash
vault token revoke -self
VAULT_TOKEN=$(vault login -no-store -token-only -method=userpass username=alice password=alice-he4rt)
export VAULT_TOKEN
vault write -field=plaintext transit/decrypt/he4rt-demo "ciphertext=$rewrapped" | base64 -d
printf '\n'
vault token revoke -self
unset VAULT_TOKEN plaintext ciphertext http_ciphertext rewrapped
```

Trechos reais, com ciphertext redigido. Os números mudam se a chave já foi rotacionada:

```text
latest_version            2
vault:v2:XXXX
he4rt
```

## Por que isso importa

Os clientes que cifram e decifram nunca recebem os bytes da chave `he4rt-demo`, que não é exportável. Isso separa a administração da chave de seu uso. Rotacionar não migra automaticamente os ciphertexts guardados pela aplicação nem invalida imediatamente as versões antigas. Planeje o rewrap e verifique a migração antes de restringir a decifragem de versões antigas. O ciphertext pode ir para o banco da aplicação; ainda assim, proteja tokens e plaintext e use TLS fora da demo.

## Recap / Próximo passo

KV v2 guarda dados; Transit oferece operações criptográficas. Continue com os passos mantidos por outros contribuidores:

- [07 · Como o frontend fala com o Vault](07-como-o-frontend-fala-com-o-vault.md)
- [08 · Adicionando um novo tipo de segredo](08-adicionando-um-novo-tipo-de-segredo.md)
- [09 · Indo para produção](09-indo-para-producao.md)
