# 08 — Adding a new secret type

**Goal:** add a Wi-Fi template with validation, sensitive fields, and an icon without changing the HTTP client or Vault configuration.

## Type registry

The [registry](../../frontend/src/secret-types/index.ts) is the source for the types in the form and filter. Each entry maps a stable ID to an **icon**, **label**, **Zod schema**, and **field definitions**. The list and form are derived from that registry.

- `sensitive` masks a field in the secret detail.
- `multiline` enables a multiline editor; if the field is also sensitive, reveal it to edit.
- `generator` adds a password generator to the field. **Usar senha** (use password) fills it.
- `fields: null` is used by `generic`: rows accept text or JSON values. A missing or unknown type ID also falls back to generic, without assuming any field value is public.

The display title and type live in the path's `custom_metadata`, not inside each version. Vault does not enforce the UI's Zod schema: another client can still write different data. Restoring a version copies just its data into a **new version**, without rolling back title or type.

## Example: Wi-Fi

1. Create `frontend/src/secret-types/wifi.ts` with the following code. The example labels are already in [`i18n.ts`](../../frontend/src/i18n.ts). Keep any additional translations in that module too.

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

2. In `frontend/src/secret-types/index.ts`, add `import { wifi } from "./wifi";` and put `wifi` in the `secretTypes` object. Run the checks from the repo root:

   ```sh
   npm --prefix frontend run format
   npm --prefix frontend run typecheck
   npm --prefix frontend test
   ```

3. Reuse Vite if it's already running from this checkout, or stop it with **Ctrl+C** and run `make web-dev` from the root. Open the URL printed by Vite. Sign in to the lab as `alice` / `alice-he4rt`. In **Novo segredo** (new secret), select **Rede Wi-Fi**, title it `Wi-Fi do laboratório`, and use the path `lab/wifi-exemplo`. Enter the fictional SSID `He4rt-Lab` and a demo password at least eight characters long. You can also generate it from the password field. Reveal **Notas** (notes) to add a fictional note such as `Somente no laboratório`. Save the secret.
4. In **Como isso funciona**, find `POST /v1/secret/data/users/alice/lab/wifi-exemplo` followed by `PATCH /v1/secret/metadata/users/alice/lab/wifi-exemplo`. For a new path, the first response reports version `1`; the second returns `204` with no body. If only the second operation fails, the data was already written, and the UI reports a partial save. Choose **Tentar apenas os metadados novamente** (retry metadata only) without writing another version.

**Why it matters:** adding a template requires one module and a registry entry, not a new endpoint. Add valid and invalid examples for the new schema in `frontend/src/secret-types/registry.test.ts`.

## Verify data and metadata

In a separate terminal, use an **Alice** token. The `jq` filters print field names, versions, and metadata without printing the password:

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

Output captured from Vault 2.2.2 with this payload and metadata (including notes):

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

Filter the tree by `wifi` or the title. Open the secret and check that **Revelar** (reveal) shows the masked password temporarily. This Wi-Fi type is distinct from the seeded shared secret `shared/team/wifi`, which is a note.

## Recap / Next step

The schema models the data, the fields drive the UI, and Vault stores the type ID in separate metadata. Continue to [09 — Going to production](09-going-to-production.md).
