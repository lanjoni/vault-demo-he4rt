import { Box } from "lucide-react";
import { z } from "zod";
import { t } from "../i18n";
import type { SecretType } from "./types";

export const generic = {
  label: t.types.generic,
  icon: Box,
  schema: z.record(z.string().min(1), z.json()),
  fields: null,
} satisfies SecretType;
