const base = (
  import.meta.env.VITE_DOCS_BASE_URL ||
  "https://github.com/lanjoni/vault-demo-he4rt/blob/main/docs/"
).replace(/\/?$/, "/");

const sections = {
  availability: "02-subindo-e-deslacrando.md",
  auth: "03-auth-methods-e-tokens.md",
  policies: "04-policies.md",
  kv: "05-kv-v2-segredos-e-versoes.md",
  transit: "06-transit.md",
  client: "07-como-o-frontend-fala-com-o-vault.md#cliente-http-e-proxy",
  requests: "07-como-o-frontend-fala-com-o-vault.md#painel-de-requisições",
  registry: "08-adicionando-um-novo-tipo-de-segredo.md#registro-de-tipos",
} as const;

export type DocSection = keyof typeof sections;
export const docLink = (section: DocSection) => base + sections[section];
