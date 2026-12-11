# 08 — Adicionando um novo tipo de segredo

**Objetivo:** acrescentar um modelo de Wi-Fi com validação, campos sensíveis e um ícone, sem mudar o cliente HTTP nem a configuração do Vault.

## Registro de tipos

O [registro](../frontend/src/secret-types/index.ts) é a fonte dos tipos que aparecem no formulário e no filtro. Cada entrada associa um ID estável a **ícone**, **rótulo**, **schema Zod** e **campos**. A lista e o formulário são derivados desse registro.

- `sensitive` mascara um campo enquanto você visualiza o segredo.
- `multiline` usa um editor de várias linhas; se também for sensível, revele para editar.
- `generator` oferece o gerador no campo e preenche o valor ao escolher **Usar senha**.
- `fields: null` é usado pelo tipo `generic`: as linhas aceitam valores de texto ou JSON. ID ausente ou desconhecido também abre como genérico, sem assumir que algum valor é público.

Título e tipo ficam no `custom_metadata` do caminho, não no conteúdo de cada versão. O Vault não valida o schema da UI: um cliente externo ainda pode gravar dados diferentes. Restaurar uma versão copia somente os dados para uma **nova versão**, sem voltar o título e o tipo.

## Exemplo: Wi-Fi

1. Crie `frontend/src/secret-types/wifi.ts` com o código abaixo. Os rótulos do exemplo já estão em [`i18n.ts`](../frontend/src/i18n.ts). Use esse módulo também para quaisquer novas traduções.

   ```ts
   import { Wifi } from "lucide-react";
   import { z } from "zod";
   import { t } from "../i18n";
   import type { SecretType } from "./types";

   export const wifi = {
     label: t.examples.wifi,
     icon: Wifi,
     schema: z.object({
       ssid: z.string().min(1),
       password: z.string().min(8),
       notes: z.string().optional(),
     }),
     fields: [
       { key: "ssid", label: t.examples.ssid },
       { key: "password", label: t.labels.password, sensitive: true, generator: true },
       { key: "notes", label: t.labels.notes, sensitive: true, multiline: true },
     ],
   } satisfies SecretType;
   ```

2. Em `frontend/src/secret-types/index.ts`, adicione `import { wifi } from "./wifi";` e acrescente `wifi` ao objeto `secretTypes`. Rode as verificações a partir da raiz:

   ```sh
   npm --prefix frontend run format
   npm --prefix frontend run typecheck
   npm --prefix frontend test
   ```

3. Reuse o Vite já em execução no checkout ou pare-o com **Ctrl+C** e rode `make web-dev` na raiz. Abra a URL exibida pelo Vite. Entre como `alice` / `alice-he4rt` no laboratório. Em **Novo segredo**, selecione **Rede Wi-Fi**, título `Wi-Fi do laboratório` e caminho `lab/wifi-exemplo`. Use o SSID fictício `He4rt-Lab` e uma senha de demonstração com oito ou mais caracteres. Opcionalmente, rode o gerador no campo da senha. Revele **Notas** para digitar uma nota fictícia, como `Somente no laboratório`. Salve.
4. Em **Como isso funciona**, procure `POST /v1/secret/data/users/alice/lab/wifi-exemplo` e depois `PATCH /v1/secret/metadata/users/alice/lab/wifi-exemplo`. Em um caminho novo, a primeira resposta indica versão `1`; a segunda retorna `204` sem corpo. Se só a segunda falhar, os dados já foram escritos e a interface indica o salvamento parcial. Use **Tentar apenas os metadados novamente** sem gravar outra versão.

**Por que importa:** adicionar um modelo exige um módulo e uma entrada no registro, não um novo endpoint. O teste de schema em `frontend/src/secret-types/registry.test.ts` é o lugar para acrescentar exemplos válidos e inválidos do novo tipo.

## Verifique dados e metadados

Em outro terminal use um token da **Alice**. O `jq` imprime só nomes de campos, versão e metadados, sem mostrar a senha:

```sh
export VAULT_ADDR=http://127.0.0.1:8200
export VAULT_TOKEN
VAULT_TOKEN="$(vault login -method=userpass -token-only username=alice)"
secret_path=users/alice/lab/wifi-exemplo
vault read -format=json "secret/data/$secret_path" |
  jq '{fields: (.data.data | keys), version: .data.metadata.version}'
vault read -format=json "secret/metadata/$secret_path" |
  jq '.data.custom_metadata'
vault token revoke -self
unset VAULT_TOKEN
```

Saída capturada no Vault 2.2.2 com esse payload e metadados (incluindo notas):

```json
{
  "fields": ["notes", "password", "ssid"],
  "version": 1
}
{
  "title": "Wi-Fi do laboratório",
  "type": "wifi"
}
```

Na árvore, filtre por `wifi` ou pelo título. Abra o segredo e confira que a senha passa de mascarada a visível ao escolher **Revelar**, e é ocultada novamente. O tipo Wi-Fi deste exemplo é diferente do segredo compartilhado `shared/team/wifi` que o bootstrap já cria como anotação.

## Recap / Próximo passo

O schema modela os dados, os campos guiam a UI e o Vault guarda o ID do modelo em metadados separados. Siga para [09 — Indo para produção](09-indo-para-producao.md).
