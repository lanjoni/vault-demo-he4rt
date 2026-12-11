# Admin gerencia os dados e as chaves da demo, mas não é o token root.
path "secret/*" {
  capabilities = ["create", "read", "update", "patch", "delete", "list"]
}

path "transit/*" {
  capabilities = ["create", "read", "update", "patch", "delete", "list"]
}

# Inspeção de configuração sem permitir edição de policies ou mounts.
path "sys/policies/acl/*" {
  capabilities = ["read", "list"]
}

path "sys/mounts" {
  capabilities = ["read"]
}

path "auth/userpass/users/*" {
  capabilities = ["create", "read", "update", "delete", "list"]
}

path "identity/*" {
  capabilities = ["read"]
}
