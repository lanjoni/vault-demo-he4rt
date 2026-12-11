import type { SecretTypeId } from "../secret-types";
import { resolveTypeId } from "../secret-types";
import type { VaultClient } from "./client";
import { NotFoundError } from "./errors";

export type Entry = {
  path: string;
  name: string;
  title: string;
  type: SecretTypeId;
};

export async function listTree(
  client: VaultClient,
  root: string,
): Promise<Entry[]> {
  async function walk(parent: string): Promise<Entry[]> {
    const keys = await client.list(parent).catch((error: unknown) => {
      if (error instanceof NotFoundError) return [];
      throw error;
    });
    const entries: Entry[] = [];
    for (const key of keys) {
      const name = key.replace(/\/$/, "");
      const path = `${parent}/${name}`;
      if (key.endsWith("/")) {
        entries.push(...(await walk(path)));
      } else {
        const metadata = await client.metadata(path).catch((error: unknown) => {
          if (error instanceof NotFoundError) return null;
          throw error;
        });
        if (metadata)
          entries.push({
            path,
            name,
            title: metadata.custom_metadata?.title || name,
            type: resolveTypeId(metadata.custom_metadata?.type),
          });
      }
    }
    return entries.sort((a, b) => a.path.localeCompare(b.path, "pt-BR"));
  }
  return walk(root);
}
