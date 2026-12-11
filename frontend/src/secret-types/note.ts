import { StickyNote } from "lucide-react";
import { z } from "zod";
import { t } from "../i18n";
import type { SecretType } from "./types";

export const note = {
  label: t.types.note,
  icon: StickyNote,
  schema: z.object({ content: z.string().min(1) }),
  fields: [
    {
      key: "content",
      label: t.labels.content,
      sensitive: true,
      multiline: true,
    },
  ],
} satisfies SecretType;
