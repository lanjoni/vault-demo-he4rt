import { ArrowRight, LockKeyhole, ShieldCheck } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { t } from "../i18n";
import type { VaultClient } from "../vault/client";
import { PermissionDeniedError, VaultError } from "../vault/errors";
import { ErrorCard } from "./common";

export function Brand() {
  return (
    <div className="brand">
      <img
        className="brand-mark"
        src="/he4rt-logo.svg"
        width={38}
        height={38}
        alt=""
      />
      <span>{t.brand}</span>
    </div>
  );
}

export function Login({
  client,
  onLogin,
  error,
}: {
  client: VaultClient;
  onLogin: (token: string) => Promise<void>;
  error: unknown;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState<unknown>();
  const [availability, setAvailability] = useState<unknown>();
  const [busy, setBusy] = useState(false);

  const checkAvailability = useCallback(async () => {
    try {
      await client.sealStatus();
      setAvailability(null);
    } catch (error) {
      setAvailability(error);
    }
  }, [client]);

  useEffect(() => {
    void checkAvailability();
  }, [checkAvailability]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const name = username.trim();
    if (!/^[\p{L}\p{N}_.-]+$/u.test(name) || name === "." || name === "..") {
      setFailure(t.loginUserInvalid);
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      const auth = await client.login(name, password);
      setPassword("");
      await onLogin(auth.client_token);
    } catch (error) {
      setFailure(
        error instanceof VaultError &&
          !(error instanceof PermissionDeniedError) &&
          error.status === 400
          ? t.loginInvalid
          : error,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-shell">
      <div className="login-card">
        <div className="login-story">
          <Brand />
          <div className="login-copy">
            <div className="eyebrow">
              <ShieldCheck size={16} />
              {t.loginTag}
            </div>
            <h1>{t.loginTitle}</h1>
            <p>{t.loginIntro}</p>
          </div>
          <span className="login-decoration" aria-hidden="true">
            <LockKeyhole size={180} strokeWidth={1} />
          </span>
        </div>
        <div className="login-form stack">
          <div>
            <div className="eyebrow">{t.loginMethod} / userpass</div>
            <h2>{t.login}</h2>
          </div>
          <ErrorCard
            error={availability}
            onRetry={() => void checkAvailability()}
          />
          <ErrorCard error={failure ?? error} />
          <form className="stack" onSubmit={(event) => void submit(event)}>
            <div className="form-field">
              <label htmlFor="username">{t.username}</label>
              <input
                id="username"
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.currentTarget.value)}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="password">{t.password}</label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.currentTarget.value)}
                required
              />
            </div>
            <button type="submit" className="primary" disabled={busy}>
              {busy ? t.loading : t.login}
              <ArrowRight size={18} />
            </button>
          </form>
          <p className="demo-help">{t.demoAccount}</p>
          <small>{t.demoOnly}</small>
        </div>
      </div>
    </main>
  );
}
