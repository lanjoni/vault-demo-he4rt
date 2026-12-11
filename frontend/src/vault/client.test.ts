import { describe, expect, it, vi } from "vitest";
import { createVaultClient } from "./client";
import {
  NotFoundError,
  PermissionDeniedError,
  SealedError,
  UnavailableError,
  VaultError,
} from "./errors";
import type { VaultRequestLog } from "./log";

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });
const empty = () => new Response(null, { status: 204 });
const folder = "users/alice/ação";
const path = `${folder}/conta`;
const encoded = "users/alice/a%C3%A7%C3%A3o/conta";
const token = "hvs.example-sensitive-token";

function setup(...responses: Response[]) {
  const fetcher = vi.fn<typeof fetch>();
  for (const response of responses) fetcher.mockResolvedValueOnce(response);
  const logs: VaultRequestLog[] = [];
  const client = createVaultClient({
    token,
    fetcher,
    onLog: (log) => logs.push(log),
  });
  const calls = () =>
    fetcher.mock.calls.map(([url, options]) => [
      url,
      options?.method,
      options?.headers,
      options?.body ? (JSON.parse(String(options.body)) as unknown) : undefined,
    ]);
  return { client, fetcher, calls, logs };
}

const tokenHeader = { "X-Vault-Token": token };
const jsonHeader = { ...tokenHeader, "Content-Type": "application/json" };

describe("Vault HTTP API", () => {
  it("logs in without a token and never records login credentials or responses", async () => {
    const { client, calls, logs } = setup(
      json({ auth: { client_token: token, lease_duration: 3600 } }),
    );
    const password = "secret demo ' password";
    expect((await client.login("alice@example", password)).client_token).toBe(
      token,
    );
    expect(calls()).toEqual([
      [
        "/v1/auth/userpass/login/alice%40example",
        "POST",
        { "Content-Type": "application/json" },
        { password },
      ],
    ]);
    expect(logs).toHaveLength(1);
    const output = JSON.stringify(logs);
    expect(output).not.toContain(password);
    expect(output).not.toContain(token);
    expect(logs[0]).toMatchObject({
      status: 200,
      body: { password: "[REDACTED]" },
      docLink: expect.stringContaining("03-auth-methods-e-tokens.md"),
    });
  });

  it("uses token self endpoints for session operations", async () => {
    const info = {
      ttl: 3600,
      policies: ["default", "user"],
      entity_id: "demo-entity",
      meta: { username: "alice" },
    };
    const { client, calls } = setup(
      json({ data: info }),
      json({ auth: { lease_duration: 3600 } }),
      empty(),
    );
    expect(await client.lookupSelf()).toEqual(info);
    expect((await client.renewSelf()).lease_duration).toBe(3600);
    await expect(client.revokeSelf()).resolves.toBeUndefined();
    expect(calls()).toEqual([
      ["/v1/auth/token/lookup-self", "GET", tokenHeader, undefined],
      ["/v1/auth/token/renew-self", "POST", jsonHeader, {}],
      ["/v1/auth/token/revoke-self", "POST", jsonHeader, {}],
    ]);
  });

  it("lists with GET ?list=true and separates data writes from metadata writes", async () => {
    const metadata = {
      current_version: 1,
      custom_metadata: { title: "Título privado", type: "login" },
      versions: {},
    };
    const { client, calls, logs } = setup(
      json({ data: { keys: ["conta"] } }),
      json({ data: { version: 1 } }),
      empty(),
      json({ data: metadata }),
    );
    expect(await client.list(folder)).toEqual(["conta"]);
    expect(
      await client.writeSecret(path, { password: "kv-password" }, "create", 0),
    ).toEqual({ version: 1 });
    await client.patchMetadata(path, {
      type: "login",
      title: "Título privado",
    });
    expect(await client.metadata(path)).toEqual(metadata);
    expect(calls()).toEqual([
      [
        "/v1/secret/metadata/users/alice/a%C3%A7%C3%A3o/?list=true",
        "GET",
        tokenHeader,
        undefined,
      ],
      [
        `/v1/secret/data/${encoded}`,
        "POST",
        jsonHeader,
        { data: { password: "kv-password" }, options: { cas: 0 } },
      ],
      [
        `/v1/secret/metadata/${encoded}`,
        "PATCH",
        { ...tokenHeader, "Content-Type": "application/merge-patch+json" },
        { custom_metadata: metadata.custom_metadata },
      ],
      [`/v1/secret/metadata/${encoded}`, "GET", tokenHeader, undefined],
    ]);
    expect(logs[0]?.cliEquivalent).toContain("vault list");
    expect(logs[1]?.body).toEqual({
      data: { "[REDACTED]": "[REDACTED]" },
      options: { cas: 0 },
    });
    for (const hidden of ["kv-password", token, "Título privado"])
      expect(JSON.stringify(logs)).not.toContain(hidden);
  });

  it("targets the dedicated routes for version lifecycle actions", async () => {
    const live = {
      data: { password: "v1" },
      metadata: { version: 1, destroyed: false },
    };
    const { client, calls } = setup(
      json({ data: live }),
      empty(),
      empty(),
      empty(),
    );
    expect(await client.readSecret(path, 1)).toEqual(live);
    await client.deleteVersion(path, 1);
    await client.undeleteVersion(path, 1);
    await client.destroyVersion(path, 1);
    expect(calls()).toEqual([
      [`/v1/secret/data/${encoded}?version=1`, "GET", tokenHeader, undefined],
      [`/v1/secret/delete/${encoded}`, "POST", jsonHeader, { versions: [1] }],
      [`/v1/secret/undelete/${encoded}`, "POST", jsonHeader, { versions: [1] }],
      [`/v1/secret/destroy/${encoded}`, "PUT", jsonHeader, { versions: [1] }],
    ]);
  });

  it("reads a 404 containing deletion metadata but rejects a true 404", async () => {
    const gone = {
      data: null,
      metadata: {
        deletion_time: "2026-01-01T00:00:00Z",
        destroyed: false,
        version: 1,
      },
    };
    const destroyed = {
      data: null,
      metadata: { deletion_time: "", destroyed: true, version: 2 },
    };
    const { client, logs } = setup(
      json({ data: gone }, 404),
      json({ data: destroyed }, 404),
      json({ errors: [] }, 404),
      json({ data: gone }, 404),
    );
    await expect(client.readSecret(path, 1)).resolves.toEqual(gone);
    await expect(client.readSecret(path, 2)).resolves.toEqual(destroyed);
    await expect(client.readSecret(path, 3)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(client.metadata(path)).rejects.toBeInstanceOf(NotFoundError);
    expect(logs.map(({ status }) => status)).toEqual([404, 404, 404, 404]);
  });

  it("preserves method capability in a 403 without trusting an error body", async () => {
    const { client, logs } = setup(
      json({ errors: ["server secret"] }, 403),
      json(null, 403),
    );
    const rejected = client.writeSecret(
      path,
      { password: "test" },
      "create",
      0,
    );
    await expect(rejected).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(rejected).rejects.toMatchObject({
      capability: "create",
      path: `/v1/secret/data/${encoded}`,
      status: 403,
    });
    await expect(client.list(folder)).rejects.toMatchObject({
      capability: "list",
    });
    expect(JSON.stringify(logs)).not.toContain("server secret");
  });

  it.each([200, 403, 503])(
    "checks an authenticated 403 with lookup-self (HTTP %i)",
    async (lookupStatus) => {
      const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(json(null, 403))
        .mockResolvedValueOnce(json({ data: { ttl: 60 } }, lookupStatus));
      const onInvalidToken = vi.fn();
      const client = createVaultClient({ token, fetcher, onInvalidToken });
      await expect(client.readSecret(path)).rejects.toMatchObject({
        path: `/v1/secret/data/${encoded}`,
        status: 403,
      });
      expect(fetcher).toHaveBeenCalledTimes(2);
      expect(fetcher.mock.calls[1]?.[0]).toBe("/v1/auth/token/lookup-self");
      expect(onInvalidToken).toHaveBeenCalledTimes(
        lookupStatus === 403 ? 1 : 0,
      );
    },
  );

  it("distinguishes sealed, unavailable, and bad requests and logs each completion", async () => {
    const { client, fetcher, logs } = setup(
      json({ sealed: true }),
      json({ errors: ["Vault is sealed"] }, 503),
      json({ errors: "invalid payload" }, 503),
      json({ errors: ["invalid"] }, 400),
    );
    fetcher.mockRejectedValueOnce(new Error("private network error"));
    await expect(client.sealStatus()).rejects.toBeInstanceOf(SealedError);
    await expect(client.lookupSelf()).rejects.toBeInstanceOf(SealedError);
    await expect(client.lookupSelf()).rejects.toBeInstanceOf(UnavailableError);
    await expect(client.login("alice", "wrong")).rejects.toMatchObject({
      name: VaultError.name,
      status: 400,
    });
    await expect(client.sealStatus()).rejects.toBeInstanceOf(UnavailableError);
    expect(logs.map(({ status }) => status)).toEqual([
      200,
      503,
      503,
      400,
      null,
    ]);
    expect(logs.every(({ durationMs }) => durationMs >= 0)).toBe(true);
  });

  it("uses the named Transit key and asks for Base64 random bytes", async () => {
    const { client, calls, logs } = setup(
      json({ data: { ciphertext: "vault:v1:demo" } }),
      json({ data: { plaintext: "aGVsbG8=" } }),
      json({ data: { random_bytes: "YXNkZg==" } }),
    );
    expect(await client.encrypt("aGVsbG8=")).toBe("vault:v1:demo");
    expect(await client.decrypt("vault:v1:demo")).toBe("aGVsbG8=");
    expect(await client.random(64)).toBe("YXNkZg==");
    expect(calls()).toEqual([
      [
        "/v1/transit/encrypt/he4rt-demo",
        "POST",
        jsonHeader,
        { plaintext: "aGVsbG8=" },
      ],
      [
        "/v1/transit/decrypt/he4rt-demo",
        "POST",
        jsonHeader,
        { ciphertext: "vault:v1:demo" },
      ],
      ["/v1/sys/tools/random/64", "POST", jsonHeader, { format: "base64" }],
    ]);
    for (const hidden of ["aGVsbG8=", "vault:v1:demo", "YXNkZg=="])
      expect(JSON.stringify(logs)).not.toContain(hidden);
  });

  it("rejects path traversal before making any request", async () => {
    const { client, fetcher } = setup();
    await expect(client.login("..", "fake")).rejects.toThrow(TypeError);
    await expect(client.readSecret("users/alice/../../bob")).rejects.toThrow(
      TypeError,
    );
    await expect(client.readSecret("users/alice/..\\bob")).rejects.toThrow(
      TypeError,
    );
    expect(fetcher).not.toHaveBeenCalled();
  });
});
