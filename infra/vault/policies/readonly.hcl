# Leitura e listagem só no espaço compartilhado. Sem update, escrita recebe 403.
path "secret/data/shared/*" {
  capabilities = ["read", "list"]
}

path "secret/metadata/shared/*" {
  capabilities = ["read", "list"]
}

path "secret/metadata/shared" {
  capabilities = ["read", "list"]
}
