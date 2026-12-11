import { useState } from "react";
import { t } from "../i18n";
import { isSecretPath } from "../vault/path";
import { ErrorCard } from "./common";

export function OpenByPath({ onOpen }: { onOpen: (path: string) => void }) {
  const [path, setPath] = useState("");
  const [invalid, setInvalid] = useState(false);

  return (
    <section className="workspace stack">
      <h1>{t.openByPath}</h1>
      <ErrorCard error={invalid ? t.invalidPath : null} />
      <form
        className="surface stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const exact = path.trim();
          if (isSecretPath(exact)) onOpen(exact);
          else setInvalid(true);
        }}
      >
        <div className="form-field">
          <label htmlFor="exact-path">{t.exactPath}</label>
          <input
            id="exact-path"
            value={path}
            required
            aria-invalid={invalid || undefined}
            aria-describedby="exact-path-help"
            onChange={(event) => {
              setPath(event.currentTarget.value);
              setInvalid(false);
            }}
          />
          <small id="exact-path-help">{t.openPathHelp}</small>
        </div>
        <div className="actions">
          <button className="primary" type="submit">
            {t.open}
          </button>
        </div>
      </form>
    </section>
  );
}
