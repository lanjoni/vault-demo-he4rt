import { CreditCard } from "lucide-react";
import { z } from "zod";
import { t } from "../i18n";
import type { SecretType } from "./types";

export const card = {
  label: t.types.card,
  icon: CreditCard,
  schema: z.object({
    holder: z.string().min(1),
    number: z.string().regex(/^\d[\d -]{10,24}\d$/),
    expiry: z.string().regex(/^(0[1-9]|1[0-2])\/\d{2}$/),
    cvv: z.string().regex(/^\d{3,4}$/),
    brand: z.string().min(1),
  }),
  fields: [
    { key: "holder", label: t.labels.holder },
    { key: "number", label: t.labels.number, sensitive: true },
    { key: "expiry", label: t.labels.expiry, sensitive: true },
    { key: "cvv", label: t.labels.cvv, sensitive: true },
    { key: "brand", label: t.labels.brand },
  ],
} satisfies SecretType;
