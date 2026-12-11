import type { LucideIcon } from "lucide-react";
import type { z } from "zod";

export type Field = {
  key: string;
  label: string;
  sensitive?: boolean;
  multiline?: boolean;
  generator?: boolean;
};

export type SecretType = {
  label: string;
  icon: LucideIcon;
  schema: z.ZodType;
  fields: readonly Field[] | null;
};
