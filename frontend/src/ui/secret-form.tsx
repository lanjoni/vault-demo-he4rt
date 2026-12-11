import { Dices, Plus, Save, Trash2 } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { t } from "../i18n";
import { resolveTypeId, type SecretTypeId, secretTypes } from "../secret-types";
import type { Field } from "../secret-types/types";
import type { SecretData, VaultClient } from "../vault/client";
import { isSecretPath } from "../vault/path";
import { ErrorCard } from "./common";
import { Generator } from "./generator";
import { SecretInput } from "./sensitive";

type Row = { id: number; key: string; value: string; format: "text" | "json" };
type Existing = {
  path: string;
  title: string;
  type: SecretTypeId;
  data: SecretData;
  cas: number;
};
export type Saved = {
  path: string;
  pendingMetadata?: { error: unknown; retry: () => Promise<void> };
};

const text = (value: unknown) =>
  typeof value === "string" ? value : (JSON.stringify(value) ?? "");

function GenericRow({
  row,
  update,
  remove,
}: {
  row: Row;
  update: (row: Row) => void;
  remove: () => void;
}) {
  const id = useId();
  return (
    <div className="generic-row">
      <div className="form-field">
        <label htmlFor={`${id}-key`}>{t.rowKey}</label>
        <input
          id={`${id}-key`}
          value={row.key}
          onChange={(event) =>
            update({ ...row, key: event.currentTarget.value })
          }
        />
      </div>
      <div className="form-field">
        <label htmlFor={`${id}-value`}>{t.rowValue}</label>
        <SecretInput
          id={`${id}-value`}
          label={t.rowValue}
          value={row.value}
          sensitive
          onChange={(value) => update({ ...row, value })}
        />
      </div>
      <div className="form-field">
        <label htmlFor={`${id}-format`}>{t.rowFormat}</label>
        <select
          id={`${id}-format`}
          value={row.format}
          onChange={(event) =>
            update({
              ...row,
              format: event.currentTarget.value === "json" ? "json" : "text",
            })
          }
        >
          <option value="text">{t.textFormat}</option>
          <option value="json">{t.jsonFormat}</option>
        </select>
      </div>
      <button
        type="button"
        className="icon-button"
        aria-label={t.removeRow}
        onClick={remove}
      >
        <Trash2 size={17} />
      </button>
    </div>
  );
}

export function SecretForm({
  client,
  root,
  existing,
  onSaved,
  onCancel,
}: {
  client: VaultClient;
  root: string;
  existing?: Existing;
  onSaved: (saved: Saved) => void;
  onCancel: () => void;
}) {
  const [type, setType] = useState<SecretTypeId>(existing?.type ?? "login");
  const [title, setTitle] = useState(existing?.title ?? "");
  const [path, setPath] = useState("");
  const [fields, setFields] = useState<SecretData>(existing?.data ?? {});
  const [rows, setRows] = useState<Row[]>(() =>
    Object.entries(existing?.data ?? {}).map(([key, value], index) => ({
      id: index,
      key,
      value: text(value),
      format: typeof value === "string" ? "text" : "json",
    })),
  );
  const [nextId, setNextId] = useState(rows.length);
  const [generatorField, setGeneratorField] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [invalid, setInvalid] = useState<string[]>([]);
  const definition = secretTypes[type];
  const putField = (key: string, value: string) =>
    setFields((old) => ({ ...old, [key]: value }));
  const spec: readonly Field[] | null = definition.fields;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const relative = path.trim();
    setError(null);
    setInvalid([]);
    const trimmedTitle = title.trim();
    const tooLong = new TextEncoder().encode(trimmedTitle).length > 512;
    const invalidPath = !existing && !isSecretPath(relative);
    if (!trimmedTitle || tooLong || invalidPath) {
      setError(tooLong ? t.titleTooLong : t.invalidForm);
      setInvalid([
        !trimmedTitle || tooLong ? "title" : "",
        invalidPath ? "path" : "",
      ]);
      return;
    }
    let data: SecretData;
    if (!spec) {
      try {
        const keys = rows.map((row) => row.key);
        if (
          new Set(keys).size !== keys.length ||
          keys.some((key) => !key.trim())
        )
          throw new Error();
        data = Object.fromEntries(
          rows.map((row) => [
            row.key,
            row.format === "json"
              ? (JSON.parse(row.value) as unknown)
              : row.value,
          ]),
        );
      } catch {
        setError(t.invalidGeneric);
        return;
      }
    } else {
      data = Object.fromEntries(
        spec
          .map(({ key }) => [key, fields[key]])
          .filter(([, value]) => value !== undefined),
      );
    }
    const parsed = definition.schema.safeParse(data);
    if (!parsed.success) {
      setInvalid(parsed.error.issues.map((issue) => String(issue.path[0])));
      setError(spec ? t.invalidField : t.invalidGeneric);
      return;
    }

    const fullPath = existing?.path ?? `${root}/${relative}`;
    setBusy(true);
    try {
      const payload = spec
        ? {
            ...(existing?.type === type ? existing.data : {}),
            ...(parsed.data as SecretData),
          }
        : data;
      await client.writeSecret(
        fullPath,
        payload,
        existing ? "update" : "create",
        existing?.cas ?? 0,
      );
      const metadata = {
        ...(existing?.type !== type && { type }),
        ...(existing?.title.trim() !== trimmedTitle && { title: trimmedTitle }),
      };
      if (Object.keys(metadata).length > 0) {
        const retry = () => client.patchMetadata(fullPath, metadata);
        try {
          await retry();
        } catch (error) {
          onSaved({ path: fullPath, pendingMetadata: { error, retry } });
          return;
        }
      }
      onSaved({ path: fullPath });
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="workspace stack">
      <div className="eyebrow">KV V2 / {existing ? t.edit : t.newSecret}</div>
      <h1>{existing ? t.editing : t.newSecret}</h1>
      <p className="muted">{existing?.path ?? t.createIntro}</p>
      <ErrorCard error={error} />
      <form
        className="surface stack"
        noValidate
        onSubmit={(event) => void save(event)}
      >
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="secret-title">{t.title}</label>
            <input
              id="secret-title"
              value={title}
              placeholder={t.titleHint}
              aria-invalid={invalid.includes("title") || undefined}
              onChange={(event) => setTitle(event.currentTarget.value)}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="secret-type">{t.type}</label>
            <select
              id="secret-type"
              value={type}
              onChange={(event) => {
                setType(resolveTypeId(event.currentTarget.value));
                setError(null);
                setInvalid([]);
              }}
            >
              {Object.entries(secretTypes).map(([key, template]) => (
                <option key={key} value={key}>
                  {template.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {!existing && (
          <div className="form-field">
            <label htmlFor="secret-path">{t.relativePath}</label>
            <div className="path-input">
              <code>{root}/</code>
              <input
                id="secret-path"
                value={path}
                placeholder={t.pathHint}
                aria-invalid={invalid.includes("path") || undefined}
                aria-describedby="path-help"
                onChange={(event) => setPath(event.currentTarget.value)}
                required
              />
            </div>
            <small id="path-help">{t.pathHelp}</small>
          </div>
        )}
        <h2>{t.fields}</h2>
        {spec ? (
          spec.map((field) => (
            <div className="form-field" key={`${type}:${field.key}`}>
              <label htmlFor={`field-${field.key}`}>{field.label}</label>
              <div className="field-actions">
                <SecretInput
                  id={`field-${field.key}`}
                  label={field.label}
                  value={text(fields[field.key])}
                  onChange={(value) => putField(field.key, value)}
                  sensitive={field.sensitive}
                  multiline={field.multiline}
                  invalid={invalid.includes(field.key)}
                />
                {field.generator && (
                  <button
                    type="button"
                    aria-label={`${t.generator}: ${field.label}`}
                    onClick={() => setGeneratorField(field.key)}
                  >
                    <Dices size={17} />
                    {t.generator}
                  </button>
                )}
              </div>
            </div>
          ))
        ) : (
          <div className="stack">
            {rows.map((row) => (
              <GenericRow
                key={row.id}
                row={row}
                update={(updated) =>
                  setRows((old) =>
                    old.map((item) =>
                      item.id === updated.id ? updated : item,
                    ),
                  )
                }
                remove={() =>
                  setRows((old) => old.filter((item) => item.id !== row.id))
                }
              />
            ))}
            <button
              type="button"
              onClick={() => {
                setRows((old) => [
                  ...old,
                  { id: nextId, key: "", value: "", format: "text" },
                ]);
                setNextId(nextId + 1);
              }}
            >
              <Plus size={17} />
              {t.addRow}
            </button>
          </div>
        )}
        <div className="actions">
          <button className="primary" type="submit" disabled={busy}>
            <Save size={17} />
            {t.save}
          </button>
          <button type="button" onClick={onCancel} disabled={busy}>
            {t.cancel}
          </button>
        </div>
      </form>
      {generatorField && (
        <Generator
          client={client}
          onClose={() => setGeneratorField(null)}
          onUse={(password) => {
            putField(generatorField, password);
            setGeneratorField(null);
          }}
        />
      )}
    </section>
  );
}
