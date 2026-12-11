import {
  ArrowRight,
  Clock3,
  Dices,
  FolderOpen,
  KeyRound,
  Layers3,
  LogOut,
  RefreshCw,
  Terminal,
  UserRound,
  Waypoints,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { docLink } from "./docs/links";
import { t } from "./i18n";
import { ErrorCard, Notice } from "./ui/common";
import { Generator } from "./ui/generator";
import { Brand, Login } from "./ui/login";
import { OpenByPath } from "./ui/open-by-path";
import { RequestPanel } from "./ui/panel";
import { SecretDetail } from "./ui/secret-detail";
import { type Saved, SecretForm } from "./ui/secret-form";
import { type Group, Sidebar } from "./ui/sidebar";
import { Transit } from "./ui/transit";
import {
  createVaultClient,
  type TokenInfo,
  type VaultClient,
} from "./vault/client";
import { VaultError } from "./vault/errors";
import type { VaultRequestLog } from "./vault/log";
import { listTree } from "./vault/tree";
import { useVaultRequests } from "./vault/use-vault-requests";

const sessionKey = "he4rt-vault-token";
type Session = { token: string; info: TokenInfo; expiresAt: number };
type Page =
  | { name: "home" | "create" | "transit" | "open" }
  | { name: "detail"; path: string };

function readStoredToken() {
  try {
    return sessionStorage.getItem(sessionKey);
  } catch {
    return null;
  }
}

function storeToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(sessionKey, token);
    else sessionStorage.removeItem(sessionKey);
  } catch {
    return;
  }
}

const expiration = (ttl: number) => Date.now() + ttl * 1000;
const isInvalidToken = (error: unknown) =>
  error instanceof VaultError && (error.status === 403 || error.status === 400);

async function lookup(
  token: string,
  onLog: (log: VaultRequestLog) => void,
): Promise<Session> {
  const info = await createVaultClient({ token, onLog }).lookupSelf();
  if (!info.meta?.username || !info.entity_id || !(info.ttl > 0))
    throw new VaultError("/v1/auth/token/lookup-self", 400);
  return { token, info, expiresAt: expiration(info.ttl) };
}

const formatTtl = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((unit) => String(unit).padStart(2, "0"))
    .join(":");

function TokenInfoBar({
  info,
  expiresAt,
  onExpire,
}: {
  info: TokenInfo;
  expiresAt: number;
  onExpire: () => void;
}) {
  const [now, setNow] = useState(Date.now);
  const seconds = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (seconds === 0) onExpire();
  }, [seconds, onExpire]);

  return (
    <div className="identity">
      <span className="identity-chip">
        <UserRound size={16} />
        {t.entity}: <strong>{info.meta.username}</strong>
      </span>
      <span className="identity-chip">
        {t.policies}: <strong>{info.policies.join(", ")}</strong>
      </span>
      <span className="identity-chip ttl">
        <Clock3 size={16} />
        {t.ttl}: <strong>{formatTtl(seconds)}</strong>
      </span>
    </div>
  );
}

function Workspace({
  client,
  session,
  onRenew,
  onLogout,
  onExpire,
}: {
  client: VaultClient;
  session: Session;
  onRenew: (ttl: number) => void;
  onLogout: () => void;
  onExpire: () => void;
}) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [page, setPage] = useState<Page>({ name: "home" });
  const [generator, setGenerator] = useState(false);
  const [busy, setBusy] = useState(true);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [sessionError, setSessionError] = useState<unknown>();
  const [pendingMetadata, setPendingMetadata] =
    useState<Saved["pendingMetadata"]>();
  const [retryingMetadata, setRetryingMetadata] = useState(false);
  const [detailRevision, setDetailRevision] = useState(0);
  const personal = `users/${session.info.meta.username}`;
  const readOnly =
    session.info.policies.includes("readonly") &&
    session.info.policies.every(
      (policy) => policy === "default" || policy === "readonly",
    );
  const [scanPaths, setScanPaths] = useState(() =>
    readOnly ? ["shared"] : [personal, "shared"],
  );

  useEffect(() => {
    let active = true;
    const scan = (root: string): Promise<Group> =>
      listTree(client, root).then(
        (entries) => ({ root, entries }),
        (error: unknown) => ({ root, entries: [], error }),
      );
    void Promise.all(scanPaths.map(scan)).then((result) => {
      if (active) {
        setGroups(
          readOnly
            ? [{ root: personal, entries: [], error: t.readOnly }, ...result]
            : result,
        );
        setBusy(false);
      }
    });
    return () => {
      active = false;
    };
  }, [client, personal, readOnly, scanPaths]);

  function refresh() {
    setBusy(true);
    setScanPaths((paths) => [...paths]);
  }

  function navigate(next: Page) {
    setNotice("");
    setPendingMetadata(undefined);
    setPage(next);
  }

  function saved(result: Saved) {
    refresh();
    setNotice(result.pendingMetadata ? "" : t.saved);
    setPendingMetadata(result.pendingMetadata);
    setPage({ name: "detail", path: result.path });
  }

  async function retryMetadata() {
    if (!pendingMetadata || retryingMetadata) return;
    setRetryingMetadata(true);
    try {
      await pendingMetadata.retry();
      setPendingMetadata((old) => (old === pendingMetadata ? undefined : old));
      setDetailRevision((old) => old + 1);
      refresh();
    } catch (error) {
      setPendingMetadata((old) =>
        old === pendingMetadata ? { ...old, error } : old,
      );
    } finally {
      setRetryingMetadata(false);
    }
  }

  async function renew() {
    setSessionBusy(true);
    setSessionError(null);
    try {
      const auth = await client.renewSelf();
      onRenew(auth.lease_duration);
      setNotice(t.renewed);
    } catch (failure) {
      setSessionError(failure);
    } finally {
      setSessionBusy(false);
    }
  }

  const count = groups.reduce(
    (total, group) => total + group.entries.length,
    0,
  );

  return (
    <>
      <div className="session-strip">
        <TokenInfoBar
          info={session.info}
          expiresAt={session.expiresAt}
          onExpire={onExpire}
        />
        <div className="actions">
          <button
            type="button"
            disabled={sessionBusy}
            onClick={() => void renew()}
          >
            <RefreshCw size={16} />
            {t.renew}
          </button>
          <button type="button" onClick={onLogout}>
            <LogOut size={16} />
            {t.logout}
          </button>
        </div>
      </div>
      <div className="dashboard">
        <Sidebar
          groups={groups}
          busy={busy}
          selected={page.name === "detail" ? page.path : undefined}
          onNew={() => navigate({ name: "create" })}
          onSelect={(entry) => navigate({ name: "detail", path: entry.path })}
          onRefresh={refresh}
        />
        <main className="main-area">
          <div className="workspace-toolbar">
            <button
              type="button"
              aria-pressed={page.name !== "transit" && page.name !== "open"}
              onClick={() => navigate({ name: "home" })}
            >
              <KeyRound size={17} />
              {t.secrets}
            </button>
            <button
              type="button"
              aria-pressed={page.name === "open"}
              onClick={() => navigate({ name: "open" })}
            >
              <FolderOpen size={17} />
              {t.openByPath}
            </button>
            <button
              type="button"
              aria-pressed={page.name === "transit"}
              onClick={() => navigate({ name: "transit" })}
            >
              <Waypoints size={17} />
              {t.transit}
            </button>
            <button type="button" onClick={() => setGenerator(true)}>
              <Dices size={17} />
              {t.generator}
            </button>
          </div>
          <div className="workspace-feedback stack">
            <ErrorCard error={sessionError} />
            {notice && <Notice>{notice}</Notice>}
            {pendingMetadata && (
              <>
                <div className="message warning">
                  <span role="status">{t.partialSave}</span>
                  <button
                    type="button"
                    disabled={retryingMetadata}
                    onClick={() => void retryMetadata()}
                  >
                    {t.retryMetadata}
                  </button>
                </div>
                <ErrorCard error={pendingMetadata.error} />
              </>
            )}
            {groups.map((group) =>
              group.error && group.error !== t.readOnly ? (
                <ErrorCard
                  key={group.root}
                  error={group.error}
                  onRetry={refresh}
                />
              ) : null,
            )}
          </div>
          {page.name === "home" && (
            <section className="workspace stack">
              <div className="eyebrow">
                <Layers3 size={17} />
                {t.landingTag}
              </div>
              <h1>{t.landingTitle}</h1>
              <p className="muted">{t.landingIntro}</p>
              <div className="surface landing-card">
                <div className="landing-icon">
                  <KeyRound size={26} />
                </div>
                <div>
                  <div className="metric">
                    <strong>{count}</strong> {t.landingMetric}
                  </div>
                  <p className="muted">{t.noSelection}</p>
                  <a href={docLink("kv")} target="_blank" rel="noreferrer">
                    {t.landingGuide}
                    <ArrowRight size={16} />
                  </a>
                </div>
              </div>
            </section>
          )}
          {page.name === "create" && (
            <SecretForm
              client={client}
              root={personal}
              onSaved={saved}
              onCancel={() => navigate({ name: "home" })}
            />
          )}
          {page.name === "open" && (
            <OpenByPath onOpen={(path) => navigate({ name: "detail", path })} />
          )}
          {page.name === "detail" && (
            <SecretDetail
              key={`${page.path}:${detailRevision}`}
              path={page.path}
              root={personal}
              client={client}
              onSaved={saved}
              onChanged={refresh}
            />
          )}
          {page.name === "transit" && <Transit client={client} />}
        </main>
      </div>
      {generator && (
        <Generator client={client} onClose={() => setGenerator(false)} />
      )}
    </>
  );
}

export function App() {
  const [stored] = useState(readStoredToken);
  const [session, setSession] = useState<Session | null>(null);
  const [restoring, setRestoring] = useState(Boolean(stored));
  const [error, setError] = useState<unknown>();
  const { logs, scope, reset } = useVaultRequests();
  const [panel, setPanel] = useState(false);
  const panelToggle = useRef<HTMLButtonElement>(null);
  const closePanel = useCallback(() => {
    setPanel(false);
    panelToggle.current?.focus();
  }, []);
  const logout = useCallback(
    (failure?: unknown) => {
      if (!scope.isCurrent()) return;
      const signedOut = reset();
      setPanel(false);
      storeToken(null);
      setSession(null);
      setError(failure ?? null);
      return signedOut;
    },
    [scope, reset],
  );
  const expire = useCallback(() => logout(t.sessionInvalid), [logout]);
  const token = session?.token;
  const client = useMemo(
    () =>
      createVaultClient({ token, onLog: scope.onLog, onInvalidToken: expire }),
    [token, scope, expire],
  );

  useEffect(() => {
    if (!stored || !restoring) return;
    let active = true;
    void lookup(stored, scope.onLog).then(
      (value) => {
        if (active) {
          setSession(value);
          setRestoring(false);
        }
      },
      (failure: unknown) => {
        if (active) {
          if (isInvalidToken(failure)) logout(t.sessionInvalid);
          else setError(failure);
          setRestoring(false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [scope, stored, restoring, logout]);

  async function login(nextToken: string) {
    setError(null);
    setPanel(false);
    const nextScope = reset();
    try {
      const value = await lookup(nextToken, nextScope.onLog);
      if (!nextScope.isCurrent()) return;
      storeToken(nextToken);
      setSession(value);
    } catch (failure) {
      if (!isInvalidToken(failure)) throw failure;
      setError(t.sessionInvalid);
    }
  }

  function signOut() {
    const signedOut = logout();
    if (!signedOut) return;
    void client.revokeSelf().catch((failure: unknown) => {
      if (signedOut.isCurrent() && !isInvalidToken(failure)) setError(failure);
    });
  }

  return (
    <>
      <header className="topbar">
        <Brand />
        <span className="lab-label">{t.lab}</span>
        <button
          ref={panelToggle}
          type="button"
          aria-expanded={panel}
          onClick={() => setPanel(!panel)}
        >
          <Terminal size={18} />
          {t.how}
          {logs.length > 0 && <span className="counter">{logs.length}</span>}
        </button>
      </header>
      <div className={panel ? "app-layout with-panel" : "app-layout"}>
        <div className="app-content">
          {restoring ? (
            <p className="waiting" role="status">
              {t.loading}
            </p>
          ) : session ? (
            <Workspace
              client={client}
              session={session}
              onExpire={expire}
              onLogout={signOut}
              onRenew={(ttl) =>
                setSession((old) =>
                  old && scope.isCurrent()
                    ? { ...old, expiresAt: expiration(ttl) }
                    : old,
                )
              }
            />
          ) : (
            <Login client={client} onLogin={login} error={error} />
          )}
        </div>
        {panel && <RequestPanel logs={logs} onClose={closePanel} />}
      </div>
    </>
  );
}
