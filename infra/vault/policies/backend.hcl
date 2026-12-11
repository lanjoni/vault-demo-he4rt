# Privilégio mínimo para o AppRole: ler dados compartilhados e operar Transit.
path "secret/data/shared/*" {
  capabilities = ["read"]
}

path "transit/encrypt/he4rt-demo" {
  capabilities = ["update"]
}

path "transit/decrypt/he4rt-demo" {
  capabilities = ["update"]
}
