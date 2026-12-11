# O alias no mount userpass liga cada login à entity com o nome do usuário.
# Vault expande o nome por token, permitindo reutilizar esta mesma policy.
path "secret/data/users/{{identity.entity.name}}/*" {
  capabilities = ["create", "read", "update", "delete", "list"]
}

# No KV v2, listagem, histórico e custom_metadata moram em metadata, não data.
path "secret/metadata/users/{{identity.entity.name}}/*" {
  capabilities = ["read", "list", "delete", "update"]
}

path "secret/metadata/users/{{identity.entity.name}}" {
  capabilities = ["list"]
}

path "secret/metadata/users/{{identity.entity.name}}/" {
  capabilities = ["list"]
}

# Estes endpoints alteram versões com update, mesmo para a exclusão lógica.
path "secret/delete/users/{{identity.entity.name}}/*" {
  capabilities = ["update"]
}

path "secret/undelete/users/{{identity.entity.name}}/*" {
  capabilities = ["update"]
}

path "secret/destroy/users/{{identity.entity.name}}/*" {
  capabilities = ["update"]
}

path "secret/data/shared/*" {
  capabilities = ["read", "list"]
}

path "secret/metadata/shared/*" {
  capabilities = ["read", "list"]
}

# Transit permite usar a chave, não ler o material criptográfico nem rotacioná-lo.
path "transit/encrypt/he4rt-demo" {
  capabilities = ["update"]
}

path "transit/decrypt/he4rt-demo" {
  capabilities = ["update"]
}

# Fonte de aleatoriedade opcional para gerar senhas; não armazena os valores.
path "sys/tools/random/*" {
  capabilities = ["update"]
}

path "sys/tools/random" {
  capabilities = ["update"]
}

# O token pode inspecionar, renovar e revogar a si mesmo (também na default).
path "auth/token/lookup-self" {
  capabilities = ["read"]
}

path "auth/token/renew-self" {
  capabilities = ["update"]
}

path "auth/token/revoke-self" {
  capabilities = ["update"]
}
