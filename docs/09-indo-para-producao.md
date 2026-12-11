# 09 · Indo para produção

[English](en/09-going-to-production.md)

## Objetivo

Transformar as decisões do laboratório em uma lista de verificações para staging. `vault server -dev` se inicializa e se deslacra sozinho, usa memória e expõe um root conhecido nesta demo. O Raft da demo preserva dados, mas tem um só nó, HTTP sem TLS e as shares junto do root em `.vault/init.json`. **Nenhum desses modos é uma configuração de produção.** Não rode `make bootstrap` nem `make seed` em produção.

Os comandos abaixo supõem um ambiente de staging dedicado, `vault` 2.2.2, `curl` e `jq`. Use shells separados para as identidades indicadas e desative o tracing de shell. As saídas marcadas como capturadas são de um Raft de staging de um nó, com TLS; KMS, failover e upgrades precisam ser ensaiados no ambiente alvo.

## TLS e backend para o frontend (BFF)

Não exponha o Vault diretamente a navegadores, nem com um proxy genérico de `/v1/`. Sirva o BFF por HTTPS e mantenha o Vault numa rede privada acessível só a serviços e operadores autorizados. O BFF valida sessão (cookie `HttpOnly`, `Secure`, `SameSite` adequado e proteção CSRF para escritas) e autorização para cada operação. Ele escolhe caminhos no servidor e usa sua própria identidade de escopo limitado. Não devolva tokens do Vault ao navegador nem registre credenciais ou payloads sensíveis. Retorne só o que a UI precisar; prefira executar operações com os segredos no servidor em vez de devolvê-los.

```mermaid
sequenceDiagram
    participant U as Navegador
    participant B as BFF
    participant V as Vault privado
    U->>B: HTTPS: pede uma operação com cookie de sessão
    B->>B: Valida sessão e autorização para o recurso
    B->>V: HTTPS: operação permitida com identidade do serviço
    V-->>B: Resultado autorizado pela policy
    B-->>U: Somente dados necessários, sem token Vault
```

Ative TLS no listener do Vault (`tls_cert_file`, `tls_key_file`; não use `tls_disable = true`). Valide CA e nome do servidor. Se houver balanceador, proteja também o trecho dele ao Vault; mantenha o tráfego de cluster na rede privada com TLS de cluster. Para verificar um endpoint de staging, substitua o endereço e o caminho da CA:

```bash
export VAULT_ADDR=https://vault.staging.example:8200
export VAULT_CACERT=/caminho/ca.pem
curl -fsS --cacert "$VAULT_CACERT" "$VAULT_ADDR/v1/sys/health" |
  jq -c '{initialized,sealed,standby}'
```

Saída capturada para o nó ativo: `{"initialized":true,"sealed":false,"standby":false}`. Uma falha de verificação do certificado deve falhar de verdade: não use `-k` nem `VAULT_SKIP_VERIFY`.

**Por que importa:** o proxy da demo resolve a origem HTTP; um BFF muda a fronteira de autorização e mantém a identidade do Vault fora do JavaScript.

## Auto-unseal e Raft em alta disponibilidade

Antes de inicializar, configure um `seal` gerenciado, como [`awskms`](https://developer.hashicorp.com/vault/docs/configuration/seal/awskms) com IAM de workload e uma chave dedicada, ou [`transit`](https://developer.hashicorp.com/vault/docs/configuration/seal/transit) em **outro** cluster independente com uma chave dedicada e credencial restrita. Não dependa do próprio cluster para se deslacrar. Distribua as shares de recuperação entre responsáveis; elas não substituem o KMS no unseal. Proteja a disponibilidade da chave, proíba sua exclusão acidental e siga o procedimento de migração de seal ao mudar um cluster existente.

Use 3 ou 5 votantes Raft em domínios de falha distintos, discos persistentes, `node_id` e endereços de cluster únicos. Inicialize só o primeiro nó. Configure `retry_join` com verificação TLS ou, em staging, aponte a CLI ao nó novo e execute `vault operator raft join https://vault-1.staging.example:8200` (com a CA do líder, via `-leader-ca-cert` se necessário). Com Shamir, forneça ao novo nó as shares originais após o join. Com auto-unseal, verifique que o nó reinicia sem intervenção. Com um token operacional autorizado, confira no cluster:

```bash
vault status -format=json | jq -c '{sealed,storage_type,ha_enabled}'
vault operator raft list-peers
```

Saída capturada: `{"sealed":false,"storage_type":"raft","ha_enabled":true}`. O laboratório de staging mostrou só `staging-1`, `leader`, `true` em `Voter`. Num cluster de 3 nós saudável, espere 3 votantes, 1 líder e 2 seguidores. Teste a perda de um nó e confira a eleição e as leituras/escritas.

**Por que importa:** `ha_enabled` não prova redundância. Raft precisa de maioria (2 de 3 ou 3 de 5); auto-unseal não resolve perda de quórum nem indisponibilidade do provedor do seal.

## Policies, TTLs e response wrapping

Separe identidades humanas (por exemplo, OIDC) e de serviços (por exemplo, Kubernetes, identidade de nuvem ou AppRole). Conceda somente capacidades necessárias nos caminhos exatos; não use root nem a policy `admin` da demo em serviços. Teste permissões **e** negativas com `vault token capabilities`. Ajuste TTL e TTL máximo à operação e renove apenas enquanto a identidade ainda estiver autorizada.

Este exemplo de staging supõe que o auth `approle` e uma policy `backend` de privilégio mínimo já existem. O operador configura credenciais curtas e o emissor autorizado envia ao serviço, por canal protegido, **só** o wrapping token de uso único (o `role_id` segue separadamente):

```bash
vault write auth/approle/role/backend-demo token_policies=backend \
  token_ttl=15m token_max_ttl=1h secret_id_ttl=10m secret_id_num_uses=1
wrap_token=$(vault write -wrap-ttl=2m -format=json -force \
  auth/approle/role/backend-demo/secret-id | jq -er '.wrap_info.token')
```

No serviço, supondo `wrap_token` e `role_id` recebidos, use um diretório privado e temporário. Valide o caminho **antes** do unwrap. A resposta do login contém o token do serviço; o filtro só imprime dados inofensivos para esta verificação de staging (em produção, consuma o token no serviço, por exemplo via Vault Agent).

```bash
(
  set -euo pipefail
  umask 077
  tmp=$(mktemp -d)
  trap 'rm -rf -- "$tmp"' EXIT
  VAULT_TOKEN="$wrap_token" vault write -format=json -force sys/wrapping/lookup |
    jq -e '.data | select(.creation_path == "auth/approle/role/backend-demo/secret-id") | {creation_path,creation_ttl}'
  VAULT_TOKEN="$wrap_token" vault unwrap -format=json | jq -er '.data.secret_id' > "$tmp/secret-id"
  vault write -format=json auth/approle/login role_id="$role_id" secret_id=@"$tmp/secret-id" |
    jq -c '.auth | {lease_duration,renewable,policies}'
)
```

Saída capturada: `creation_ttl` de `120` segundos para o wrapping token e `{"lease_duration":900,"renewable":true,"policies":["backend","default"]}` no login. Se o token chegou usado, expirou ou tem outro caminho, não prossiga; investigue antes de reemitir.

**Por que importa:** o `secret_id` não passa pelos intermediários. O wrapping token ainda é uma credencial e seu TTL é independente do TTL do SecretID e do token do serviço.

## Auditoria

Habilite pelo menos dois dispositivos com destinos independentes. Exemplo em staging; prepare os diretórios e permissões para o processo Vault em **todos** os nós antes de habilitar. Em produção, use armazenamento independente para cada destino, rotação e coleta com acesso restrito. Não use `log_raw`.

```bash
vault audit enable -path=primary file file_path=/var/log/vault-audit/requests.jsonl
vault audit enable -path=secondary file file_path=/mnt/audit-secondary/requests.jsonl
vault audit list
```

Saída capturada com caminhos locais de staging: `primary/` e `secondary/`, ambos `file`. Gere uma requisição autenticada de teste e confira seus registros nos dois destinos; não envie logs com dados sensíveis a serviços públicos.

**Por que importa:** se nenhum dispositivo habilitado puder gravar, Vault recusa as requisições que precisa auditar. Monitore cada destino, não só o processo Vault.

## Revogação do root e geração em emergência

Antes de revogar o root inicial, confirme um login administrativo independente e ensaie o procedimento de emergência. No Vault 2.2.2, `generate-root` exige autenticação **por padrão**. Reserve a policy abaixo a operadores nominados de emergência, via autenticação independente que emita tokens curtos, com controles como MFA, aprovação e auditoria. Não conceda a policy a serviços nem habilite acesso anônimo como configuração normal.

```hcl
path "sys/generate-root/attempt" {
  capabilities = ["read", "update", "delete"]
}
path "sys/generate-root/update" {
  capabilities = ["update"]
}
```

No shell do bootstrap, confira que você está usando o token inicial, revogue-o e descarte suas cópias. Não crie a única credencial administrativa como filha desse token: a revogação também pode atingir os descendentes e suas leases.

```bash
vault token lookup -format=json | jq -e '.data.policies | index("root") != null'
vault token revoke -self
unset VAULT_TOKEN
```

Para uma emergência, em sessões privadas (sem gravação de tela ou de saída), operadores autenticados coordenam o quórum. O coordenador guarda o OTP, compartilha só o nonce com os titulares e decodifica o token em seguida. Cada operador envia sua própria share no prompt oculto: share de unseal com Shamir, ou share de recuperação com auto-unseal.

```bash
vault operator generate-root -init
vault operator generate-root -status
vault operator generate-root -nonce="$nonce"
```

A última submissão retorna um token **codificado**. O coordenador o captura por um meio privado e usa o OTP original para decodificar. O exemplo não imprime o root; faça apenas a operação aprovada com ele (não grave no token helper) e revogue-o imediatamente:

```bash
root_token=$(printf '%s' "$encoded_token" | vault operator generate-root -decode=- -otp="$otp")
VAULT_TOKEN="$root_token" vault token revoke -self
unset root_token encoded_token otp nonce
```

Saída JSON capturada em staging com Shamir, filtrada: `{"progress":2,"required":2,"complete":true}`. Após a revogação: `Success! Revoked token (if it existed)`. Se precisar abortar a tentativa antes do quórum, use `vault operator generate-root -cancel` com a identidade autorizada.

**Por que importa:** root ignora ACLs e pode durar indefinidamente. Um playbook ensaiado troca uma credencial permanente por uma operação controlada, auditável e de curta duração.

## Backups, monitoramento e upgrades

Faça snapshots periódicos com uma identidade dedicada autorizada em `sys/storage/raft/snapshot`. Grave em diretório protegido e envie uma cópia criptografada para armazenamento separado e com acesso controlado. Restrinja também a configuração, as shares de recuperação e o acesso ao KMS necessários à recuperação. Não trate um snapshot como substituto desses itens.

```bash
(umask 077; vault operator raft snapshot save raft.snap)
vault operator raft snapshot inspect raft.snap
vault operator raft autopilot state
```

`inspect` mostrou `ID bolt-snapshot` e `Version 1` em staging. A operação de backup só conta quando o restore foi validado: ensaie `vault operator raft snapshot restore raft.snap` **somente em um ambiente isolado** com o material de seal apropriado. O comando pode retornar antes do Vault estar pronto; verifique os logs, a saúde, os logins e leituras de teste antes de liberar tráfego.

Monitore `/v1/sys/health` considerando os estados ativo, standby, lacrado e não inicializado; não trate standby como falha do processo. Colete métricas de forma autenticada e alerte para perda de quórum, mudanças de líder, latência, erros, disco, falhas de auditoria, expiração de certificados e snapshots atrasados.

Para upgrades, consulte as [instruções e notas da versão](https://developer.hashicorp.com/vault/docs/upgrade), valide em staging com backup e plano de recuperação, e só então atualize em janela controlada. Se o caminho de upgrade permitir rolling upgrade, atualize um standby de cada vez e espere que volte saudável antes de prosseguir; coordene o step-down e atualize o antigo ativo por último. Espere versões e peers corretos, líder eleito e operações de teste bem-sucedidas após a mudança. Não presuma que voltar o binário é um rollback seguro.

**Por que importa:** alta disponibilidade tolera falhas de nós, mas não exclusões, erros de configuração ou perda de chaves. Backups testados e sinais operacionais permitem recuperar com confiança.

## Recap / Próximo passo

Use BFF e TLS, acesso de privilégio mínimo, auditoria, quórum e recuperação ensaiada. Volte ao [roteiro de workshop](../README.md#roteiro-do-workshop-40-min) ou aprofunde-se no [guia de hardening do Vault](https://developer.hashicorp.com/vault/docs/concepts/production-hardening).
