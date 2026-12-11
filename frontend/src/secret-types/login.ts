import { KeyRound } from "lucide-react";
import { z } from "zod";
import { t } from "../i18n";
import type { SecretType } from "./types";

export const login = {
  label: t.types.login,
  icon: KeyRound,
  schema: z.object({
    username: z.string().min(1),
    password: z.string().min(1),
    url: z.url().or(z.literal("")).optional(),
    notes: z.string().optional(),
  }),
  fields: [
    { key: "username", label: t.labels.username },
    {
      key: "password",
      label: t.labels.password,
      sensitive: true,
      generator: true,
    },
    { key: "url", label: t.labels.url },
    { key: "notes", label: t.labels.notes, multiline: true, sensitive: true },
  ],
} satisfies SecretType;
