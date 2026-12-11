import { Fingerprint } from "lucide-react";
import { z } from "zod";
import { t } from "../i18n";
import type { SecretType } from "./types";

export const apiKey = {
  label: t.types.apiKey,
  icon: Fingerprint,
  schema: z.object({
    service: z.string().min(1),
    key: z.string().min(1),
    secret: z.string().optional(),
    notes: z.string().optional(),
  }),
  fields: [
    { key: "service", label: t.labels.service },
    { key: "key", label: t.labels.key, sensitive: true, generator: true },
    { key: "secret", label: t.labels.secret, sensitive: true, generator: true },
    { key: "notes", label: t.labels.notes, multiline: true, sensitive: true },
  ],
} satisfies SecretType;
