ui = true

# A expansão de um nome de entity não pode introduzir segmentos extras na policy.
deny_slash_in_templated_paths = true

# Mesmo Raft persistente do Compose, mas com estado local separado.
storage "raft" {
  path    = "./.vault-data"
  node_id = "he4rt-native"
}

# Acesso exclusivamente local. TLS desligado só para o laboratório.
listener "tcp" {
  address         = "127.0.0.1:8200"
  cluster_address = "127.0.0.1:8201"
  tls_disable     = true
}

# A API e a comunicação interna do cluster usam portas distintas.
api_addr     = "http://127.0.0.1:8200"
cluster_addr = "https://127.0.0.1:8201"

# Raft usa arquivos mapeados em memória; não os trave com mlock.
# Em produção, desabilite swap e proteja o host.
disable_mlock = true
