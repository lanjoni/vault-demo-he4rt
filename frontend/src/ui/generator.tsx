import { Dices, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { t } from "../i18n";
import { type Charset, charsets, generatePassword } from "../password";
import type { VaultClient } from "../vault/client";
import { bytesFromBase64 } from "../vault/encoding";
import { Dialog, ErrorCard } from "./common";
import { SecretValue } from "./sensitive";

const choices = Object.keys(charsets) as Charset[];

export function Generator({
  client,
  onClose,
  onUse,
}: {
  client: VaultClient;
  onClose: () => void;
  onUse?: (password: string) => void;
}) {
  const [length, setLength] = useState("24");
  const [selected, setSelected] = useState(choices);
  const [result, setResult] = useState<{ value: string; id: number } | null>(
    null,
  );
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);

  async function generate(remote: boolean) {
    if (
      !Number.isInteger(Number(length)) ||
      Number(length) < 8 ||
      Number(length) > 128 ||
      !selected.length
    ) {
      setError(t.generateInvalid);
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const value = await generatePassword(
        Number(length),
        selected,
        remote
          ? async (size) => bytesFromBase64(await client.random(size))
          : undefined,
      );
      setResult((old) => ({ value, id: (old?.id ?? 0) + 1 }));
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={t.generator} onClose={onClose}>
      <p className="muted">{t.generatorIntro}</p>
      <label htmlFor="password-length">{t.length}</label>
      <input
        id="password-length"
        type="number"
        min={8}
        max={128}
        value={length}
        onChange={(event) => setLength(event.currentTarget.value)}
      />
      <fieldset className="check-grid">
        {choices.map((key) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={selected.includes(key)}
              onChange={(event) => {
                setSelected(
                  event.currentTarget.checked
                    ? [...selected, key]
                    : selected.filter((item) => item !== key),
                );
              }}
            />
            {t[key]}
          </label>
        ))}
      </fieldset>
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => void generate(false)}
        >
          <Dices size={17} />
          {t.localGenerate}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void generate(true)}
        >
          <ShieldCheck size={17} />
          {t.vaultGenerate}
        </button>
      </div>
      {busy && <p role="status">{t.generating}</p>}
      <ErrorCard error={error} />
      {result && (
        <div className="stack">
          <SecretValue
            key={result.id}
            label={t.generated}
            value={result.value}
            sensitive
          />
          {onUse && (
            <button
              type="button"
              className="primary"
              onClick={() => onUse(result.value)}
            >
              {t.usePassword}
            </button>
          )}
        </div>
      )}
    </Dialog>
  );
}
