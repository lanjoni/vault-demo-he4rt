import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { t } from "../i18n";
import { createVaultClient } from "../vault/client";
import { PermissionDeniedError } from "../vault/errors";
import { SecretForm } from "./secret-form";

afterEach(cleanup);

function setup() {
  const client = createVaultClient();
  const write = vi
    .spyOn(client, "writeSecret")
    .mockResolvedValue({ version: 1 });
  const meta = vi.spyOn(client, "patchMetadata").mockResolvedValue(undefined);
  const onSaved = vi.fn();
  const root = "users/alice";
  render(
    <SecretForm
      client={client}
      root={root}
      onSaved={onSaved}
      onCancel={vi.fn()}
    />,
  );
  return { write, meta, onSaved, root };
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: true }), {
    target: { value },
  });
}

const save = () =>
  fireEvent.click(screen.getByRole("button", { name: t.save }));

it("rejects unsafe paths and invalid typed fields before writing", async () => {
  const { write } = setup();
  fill(t.title, "Um login");
  fill(t.relativePath, "../folder");
  save();
  expect(screen.getByRole("alert").textContent).toContain(t.invalidForm);
  fill(t.relativePath, "pessoal/conta");
  save();
  expect(screen.getByRole("alert").textContent).toContain(t.invalidField);
  expect(
    screen
      .getByLabelText(t.labels.password, { exact: true })
      .getAttribute("aria-invalid"),
  ).toBe("true");
  expect(write).not.toHaveBeenCalled();
});

it("stores generic JSON as data, then writes type and title separately", async () => {
  const { write, meta, onSaved, root } = setup();
  fill(t.title, "Configuração");
  fill(t.relativePath, "lab/dados");
  fill(t.type, "generic");
  fireEvent.click(screen.getByRole("button", { name: t.addRow }));
  fill(t.rowKey, "feature flags");
  fill(t.rowFormat, "json");
  fill(t.rowValue, "{bad JSON}");
  save();
  expect(screen.getByRole("alert").textContent).toContain(t.invalidGeneric);
  expect(write).not.toHaveBeenCalled();
  fill(t.rowValue, '{"enabled":true,"limits":[1,2]}');
  save();
  const path = `${root}/lab/dados`;
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ path }));
  expect(write).toHaveBeenCalledWith(
    path,
    { "feature flags": { enabled: true, limits: [1, 2] } },
    "create",
    0,
  );
  expect(meta).toHaveBeenCalledWith(path, {
    type: "generic",
    title: "Configuração",
  });
  expect(write).toHaveBeenCalledBefore(meta);
});

it("reports a partial save separately when the metadata request is denied", async () => {
  const { write, meta, onSaved, root } = setup();
  const path = `${root}/conta`;
  const metadataError = new PermissionDeniedError(
    `/v1/secret/metadata/${path}`,
    "patch",
  );
  meta.mockRejectedValueOnce(metadataError);
  fill(t.title, "Demo");
  fill(t.relativePath, "conta");
  fill(t.labels.username, "alice-demo");
  fill(t.labels.password, "demo-only");
  save();
  await waitFor(() =>
    expect(onSaved).toHaveBeenCalledWith({
      path,
      pendingMetadata: { error: metadataError, retry: expect.any(Function) },
    }),
  );
  expect(write).toHaveBeenCalledTimes(1);
});
