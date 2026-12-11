import { Terminal } from "lucide-react";
import { z } from "zod";
import { t } from "../i18n";
import type { SecretType } from "./types";

export const sshKey = {
  label: t.types.sshKey,
  icon: Terminal,
  schema: z.object({
    privateKey: z.string().min(1),
    publicKey: z.string().min(1),
    passphrase: z.string().optional(),
    comment: z.string().optional(),
  }),
  fields: [
    {
      key: "privateKey",
      label: t.labels.privateKey,
      sensitive: true,
      multiline: true,
    },
    { key: "publicKey", label: t.labels.publicKey, multiline: true },
    {
      key: "passphrase",
      label: t.labels.passphrase,
      sensitive: true,
      generator: true,
    },
    { key: "comment", label: t.labels.comment },
  ],
} satisfies SecretType;
