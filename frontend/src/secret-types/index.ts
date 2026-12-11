import { apiKey } from "./api-key";
import { card } from "./card";
import { generic } from "./generic";
import { login } from "./login";
import { note } from "./note";
import { sshKey } from "./ssh-key";
import type { SecretType } from "./types";

export const secretTypes = {
  login,
  apiKey,
  note,
  card,
  sshKey,
  generic,
} satisfies Record<string, SecretType>;
export type SecretTypeId = keyof typeof secretTypes;

export function resolveTypeId(id?: string | null): SecretTypeId {
  return id && Object.hasOwn(secretTypes, id)
    ? (id as SecretTypeId)
    : "generic";
}
