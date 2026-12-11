# Admin tem acesso total ao KV da demo, inclusive aos espaços pessoais.
path "secret/*" {
  capabilities = ["create", "read", "update", "patch", "delete", "list"]
}

path "transit/keys/he4rt-demo" {
  capabilities = ["read"]
}

path "transit/keys/he4rt-demo/rotate" {
  capabilities = ["update"]
}

path "transit/encrypt/he4rt-demo" {
  capabilities = ["update"]
}

path "transit/decrypt/he4rt-demo" {
  capabilities = ["update"]
}

path "transit/rewrap/he4rt-demo" {
  capabilities = ["update"]
}

# Inspeção de configuração sem permitir edição de policies ou mounts.
path "sys/policies/acl/*" {
  capabilities = ["read", "list"]
}

path "sys/mounts" {
  capabilities = ["read"]
}

path "identity/*" {
  capabilities = ["read"]
}
