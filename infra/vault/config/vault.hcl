ui = true

# A expansão de um nome de entity não pode introduzir segmentos extras na policy.
deny_slash_in_templated_paths = true

# Raft é o storage integrado: os dados do Vault sobrevivem ao container.
storage "raft" {
  path    = "/vault/file"
  node_id = "he4rt-compose"
}

# O listener aceita tráfego da rede do Compose. TLS desligado é só para a demo.
listener "tcp" {
  address         = "0.0.0.0:8200"
  cluster_address = "0.0.0.0:8201"
  tls_disable     = true
}

# Endereços anunciados na rede do Compose; a porta de cluster não é publicada.
api_addr     = "http://vault:8200"
cluster_addr = "https://vault:8201"

# Raft usa arquivos mapeados em memória: não os trave com mlock.
# Em produção, proteja o host e desabilite swap.
disable_mlock = true
