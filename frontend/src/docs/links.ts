const base = (
  import.meta.env.VITE_DOCS_BASE_URL ||
  "https://github.com/lanjoni/vault-demo-he4rt/blob/main/docs/"
).replace(/\/?$/, "/");

export const sections = {
  availability: "02-subindo-e-deslacrando.md#cli-e-api-de-init-e-unseal",
  auth: "03-auth-methods-e-tokens.md#userpass-login-de-pessoas",
  policies: "04-policies.md#capabilities-e-caminhos",
  kv: "05-kv-v2-segredos-e-versoes.md#data-metadata-e-histórico",
  transit: "06-transit.md#encrypt-e-decrypt-como-alice",
  client: "07-como-o-frontend-fala-com-o-vault.md#cliente-http-e-proxy",
  requests: "07-como-o-frontend-fala-com-o-vault.md#painel-de-requisições",
  registry: "08-adicionando-um-novo-tipo-de-segredo.md#registro-de-tipos",
} as const;

export type DocSection = keyof typeof sections;
export const docLink = (section: DocSection) => base + sections[section];
