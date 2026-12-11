import { ArrowDownUp, LockKeyhole, UnlockKeyhole } from "lucide-react";
import { useState } from "react";
import { t } from "../i18n";
import type { VaultClient } from "../vault/client";
import { fromBase64, toBase64 } from "../vault/encoding";
import { ErrorCard } from "./common";
import { SecretValue } from "./sensitive";

export function Transit({ client }: { client: VaultClient }) {
  const [plain, setPlain] = useState("");
  const [cipher, setCipher] = useState("");
  const [decoded, setDecoded] = useState<string | null>(null);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);

  async function run(encrypting: boolean) {
    setError(null);
    setBusy(true);
    setDecoded(null);
    try {
      if (encrypting) setCipher(await client.encrypt(toBase64(plain)));
      else setDecoded(fromBase64(await client.decrypt(cipher)));
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="workspace stack">
      <div className="eyebrow">
        <ArrowDownUp size={16} />
        TRANSIT / he4rt-demo
      </div>
      <h1>{t.transitTitle}</h1>
      <p className="muted">{t.transitIntro}</p>
      <ErrorCard error={error} />
      <div className="surface stack">
        <label htmlFor="transit-plain">{t.plain}</label>
        <textarea
          id="transit-plain"
          value={plain}
          onChange={(event) => setPlain(event.currentTarget.value)}
          spellCheck={false}
        />
        <button
          type="button"
          className="primary"
          disabled={busy || !plain}
          onClick={() => void run(true)}
        >
          <LockKeyhole size={17} />
          {t.encrypt}
        </button>
        <label htmlFor="transit-cipher">{t.cipher}</label>
        <textarea
          id="transit-cipher"
          value={cipher}
          placeholder="vault:v1:…"
          onChange={(event) => {
            setCipher(event.currentTarget.value);
            setDecoded(null);
          }}
          spellCheck={false}
        />
        <button
          type="button"
          disabled={busy || !cipher}
          onClick={() => void run(false)}
        >
          <UnlockKeyhole size={17} />
          {t.decrypt}
        </button>
        {decoded !== null && (
          <SecretValue
            key={decoded}
            label={t.decoded}
            value={decoded}
            sensitive
          />
        )}
        <p className="muted">{t.transitBase64}</p>
      </div>
    </section>
  );
}
