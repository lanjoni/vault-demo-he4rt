import { ArrowLeft, History, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { t } from "../i18n";
import { resolveTypeId, secretTypes } from "../secret-types";
import type { Field } from "../secret-types/types";
import type {
  SecretMetadata,
  SecretVersion,
  VaultClient,
  VersionInfo,
} from "../vault/client";
import { Dialog, ErrorCard, Notice } from "./common";
import { type Saved, SecretForm } from "./secret-form";
import { SecretValue } from "./sensitive";

type Snapshot = { metadata: SecretMetadata; item: SecretVersion };
const date = (value: string) =>
  value ? new Date(value).toLocaleString("pt-BR") : "—";
const isDeleted = (info: VersionInfo) =>
  Boolean(info.deletion_time) && Date.parse(info.deletion_time) <= Date.now();
const versionLabel = (version: number) => `${t.version} ${version}`;

export function SecretDetail({
  client,
  path,
  root,
  onSaved,
  onChanged,
}: {
  client: VaultClient;
  path: string;
  root: string;
  onSaved: (saved: Saved) => void;
  onChanged: () => void;
}) {
  const [selection, setSelection] = useState<{ version?: number }>({});
  const { version } = selection;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [edit, setEdit] = useState(false);
  const [history, setHistory] = useState(false);
  const [destroying, setDestroying] = useState<number>();
  const [deleting, setDeleting] = useState<number>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      const item = await client.readSecret(path, selection.version);
      if (!active) return;
      const metadata = await client.metadata(path);
      if (active) {
        setSnapshot({ metadata, item });
        setLoading(false);
      }
    })().catch((failure: unknown) => {
      if (active) {
        setSnapshot(null);
        setError(failure);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [client, path, selection]);

  function load(next?: number) {
    setSnapshot(null);
    setError(null);
    setLoading(true);
    setSelection({ version: next });
  }

  async function mutate(
    action: () => Promise<unknown>,
    success: string,
    goLatest = false,
  ) {
    setError(null);
    setNotice("");
    setBusy(true);
    try {
      await action();
      setNotice(success);
      load(goLatest ? undefined : version);
      onChanged();
    } catch (failure) {
      setError(failure);
    } finally {
      setDestroying(undefined);
      setDeleting(undefined);
      setBusy(false);
    }
  }

  if (!snapshot)
    return (
      <section className="workspace stack">
        <h1>{path.split("/").at(-1)}</h1>
        <ErrorCard error={error} onRetry={() => load(version)} />
        {loading && (
          <p className="muted" role="status">
            {t.loading}
          </p>
        )}
      </section>
    );

  const { metadata, item } = snapshot;
  const title =
    metadata.custom_metadata?.title || path.split("/").at(-1) || path;
  const type = resolveTypeId(metadata.custom_metadata?.type);
  const definition = secretTypes[type];
  const Icon = definition.icon;
  const current = metadata.current_version;
  const data = item.data;
  const fields = new Map<string, Field>(
    definition.fields?.map((field) => [field.key, field]),
  );
  if (edit && data)
    return (
      <SecretForm
        client={client}
        root={root}
        existing={{ path, title, type, data, cas: item.metadata.version }}
        onCancel={() => setEdit(false)}
        onSaved={(saved) => {
          setEdit(false);
          setNotice("");
          load();
          onSaved(saved);
        }}
      />
    );

  return (
    <section className="workspace stack">
      <div className="eyebrow">
        <Icon size={16} />
        KV V2 / {definition.label}
      </div>
      <div className="split detail-title">
        <div>
          <h1>{title}</h1>
          <code className="path">{path}</code>
        </div>
        <div className="actions">
          <button
            type="button"
            aria-expanded={history}
            onClick={() => setHistory(!history)}
          >
            <History size={17} />
            {t.history}
          </button>
          {data && version === undefined && (
            <button type="button" disabled={busy} onClick={() => setEdit(true)}>
              <Pencil size={17} />
              {t.edit}
            </button>
          )}
        </div>
      </div>
      <ErrorCard error={error} />
      {notice && <Notice>{notice}</Notice>}
      <div className="surface stack">
        <div className="split">
          <h2>{t.fields}</h2>
          <span className="badge">
            {versionLabel(item.metadata.version)}
            {current === item.metadata.version ? ` · ${t.current}` : ""}
          </span>
        </div>
        {version !== undefined && (
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => load()}>
              <ArrowLeft size={16} />
              {t.backToCurrent}
            </button>
            {data && item.metadata.version !== current && (
              <button
                type="button"
                disabled={busy}
                title={t.restoreHint}
                onClick={() =>
                  void mutate(
                    () => client.writeSecret(path, data, "update", current),
                    t.restored,
                    true,
                  )
                }
              >
                <RotateCcw size={16} />
                {t.restore}
              </button>
            )}
          </div>
        )}
        {version !== undefined && data && item.metadata.version !== current && (
          <p className="muted">{t.restoreHint}</p>
        )}
        {data ? (
          <div className="value-list" key={item.metadata.version}>
            {Object.entries(data).map(([key, value]) => (
              <SecretValue
                key={key}
                label={fields.get(key)?.label ?? key}
                value={
                  typeof value === "string"
                    ? value
                    : (JSON.stringify(value) ?? "")
                }
                sensitive={
                  version !== undefined ||
                  (fields.get(key)?.sensitive ?? !fields.has(key))
                }
              />
            ))}
            {Object.keys(data).length === 0 && (
              <p className="muted">{t.noData}</p>
            )}
          </div>
        ) : (
          <p className="muted">
            {item.metadata.destroyed ? t.destroyedDetail : t.deletedDetail}
          </p>
        )}
        {data && version === undefined && (
          <div>
            <button
              className="danger-button"
              type="button"
              title={t.deleteHint}
              disabled={busy}
              onClick={() => setDeleting(item.metadata.version)}
            >
              <Trash2 size={16} />
              {t.deleteShown(item.metadata.version)}
            </button>
          </div>
        )}
      </div>
      {history && (
        <div className="surface stack">
          <h2>{t.history}</h2>
          <p className="muted">{t.historyIntro}</p>
          <div className="versions">
            {Object.entries(metadata.versions)
              .sort(([a], [b]) => Number(b) - Number(a))
              .map(([id, info]) => {
                const number = Number(id);
                const deleted = isDeleted(info);
                return (
                  <section
                    className="version-row"
                    key={id}
                    aria-label={versionLabel(number)}
                  >
                    <div className="split">
                      <strong>
                        {versionLabel(number)}
                        {number === current ? ` · ${t.current}` : ""}
                      </strong>
                      <span className="badge">
                        {info.destroyed
                          ? t.destroyed
                          : deleted
                            ? t.deleted
                            : t.available}
                      </span>
                    </div>
                    <p className="muted">
                      {t.createdAt}: {date(info.created_time)}
                      {info.deletion_time
                        ? ` · ${t.deletedAt}: ${date(info.deletion_time)}`
                        : ""}
                    </p>
                    <div className="actions">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => load(number)}
                      >
                        {t.view}
                      </button>
                      {!info.destroyed &&
                        (deleted ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void mutate(
                                () => client.undeleteVersion(path, number),
                                t.changedVersion,
                              )
                            }
                          >
                            {t.undelete}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void mutate(
                                () => client.deleteVersion(path, number),
                                t.changedVersion,
                              )
                            }
                          >
                            {t.delete}
                          </button>
                        ))}
                      {!info.destroyed && (
                        <button
                          type="button"
                          className="danger-button"
                          disabled={busy}
                          onClick={() => setDestroying(number)}
                        >
                          {t.destroy}
                        </button>
                      )}
                    </div>
                  </section>
                );
              })}
          </div>
        </div>
      )}
      {deleting !== undefined && (
        <Dialog
          title={t.deleteConfirm(deleting)}
          onClose={() => {
            if (!busy) setDeleting(undefined);
          }}
        >
          <p>{t.deleteHint}</p>
          <div className="actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => setDeleting(undefined)}
            >
              {t.cancel}
            </button>
            <button
              type="button"
              className="danger-button"
              disabled={busy}
              onClick={() =>
                void mutate(
                  () => client.deleteVersion(path, deleting),
                  t.changedVersion,
                  true,
                )
              }
            >
              {t.deleteShown(deleting)}
            </button>
          </div>
        </Dialog>
      )}
      {destroying !== undefined && (
        <Dialog
          title={t.destroyTitle}
          onClose={() => {
            if (!busy) setDestroying(undefined);
          }}
        >
          <p>
            {versionLabel(destroying)} · {t.destroyHint}
          </p>
          <div className="actions">
            <button
              type="button"
              onClick={() => setDestroying(undefined)}
              disabled={busy}
            >
              {t.cancel}
            </button>
            <button
              type="button"
              className="danger-button"
              disabled={busy}
              onClick={() =>
                void mutate(
                  () => client.destroyVersion(path, destroying),
                  t.changedVersion,
                )
              }
            >
              {t.destroy}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
