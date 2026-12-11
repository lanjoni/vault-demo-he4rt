import { type DocSection, docLink } from "../docs/links";
import {
  type Capability,
  NotFoundError,
  PermissionDeniedError,
  SealedError,
  UnavailableError,
  VaultError,
} from "./errors";
import {
  commands,
  jsonContentType,
  type Method,
  type VaultRequestLog,
} from "./log";

export type SecretData = Record<string, unknown>;
export type VersionInfo = {
  created_time: string;
  deletion_time: string;
  destroyed: boolean;
};
export type SecretVersion = {
  data: SecretData | null;
  metadata: VersionInfo & {
    version: number;
    custom_metadata: Record<string, string> | null;
  };
};
export type SecretMetadata = {
  current_version: number;
  custom_metadata: Record<string, string> | null;
  versions: Record<string, VersionInfo>;
};
export type TokenInfo = {
  ttl: number;
  entity_id: string;
  meta: { username: string };
  policies: string[];
};
type Auth = { client_token: string; lease_duration: number };
type Envelope<T> = { data: T };
type Options = {
  method: Method;
  capability: Capability;
  doc: DocSection;
  body?: Record<string, unknown>;
  auth?: false;
  acceptDeletedVersion?: true;
};

const segment = (value: string) => {
  if (
    !value ||
    value === "." ||
    value === ".." ||
    value.includes("/") ||
    value.includes("\\")
  )
    throw new TypeError("Invalid Vault path segment");
  return encodeURIComponent(value);
};
const route = (path: string) => path.split("/").map(segment).join("/");
const kvPath = (kind: string, path: string) => `secret/${kind}/${route(path)}`;
let nextLogId = 0;

function deletedVersion(payload: unknown) {
  const result = (payload as Partial<Envelope<SecretVersion>> | null)?.data;
  return (
    result?.data === null &&
    (Boolean(result.metadata?.deletion_time) ||
      result.metadata?.destroyed === true)
  );
}

export function createVaultClient({
  token,
  onLog = () => {},
  onInvalidToken,
  fetcher = globalThis.fetch,
}: {
  token?: string;
  onLog?: (log: VaultRequestLog) => void;
  onInvalidToken?: () => void;
  fetcher?: typeof fetch;
} = {}) {
  const lookupEndpoint = "auth/token/lookup-self";
  let tokenCheck: Promise<void> | undefined;

  async function send<T>(endpoint: string, options: Options): Promise<T> {
    const { method, capability, doc, body } = options;
    const path = `/v1/${endpoint}`;
    const authenticated = options.auth !== false;
    const examples = commands(method, path, body ?? null, authenticated);
    const start = performance.now();
    let status: number | null = null;
    try {
      const headers: Record<string, string> = {};
      if (authenticated && token) headers["X-Vault-Token"] = token;
      if (body) headers["Content-Type"] = jsonContentType(method);
      const response = await fetcher(path, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      }).catch(() => {
        throw new UnavailableError(path, null);
      });
      status = response.status;
      const payload: unknown =
        status === 204 ? undefined : await response.json().catch(() => null);
      if (status === 403) throw new PermissionDeniedError(path, capability);
      if (
        status === 404 &&
        options.acceptDeletedVersion &&
        deletedVersion(payload)
      )
        return payload as T;
      if (status === 404) throw new NotFoundError(path, status);
      const errors = (payload as { errors?: unknown } | null)?.errors;
      if (
        status === 503 &&
        Array.isArray(errors) &&
        errors.some(
          (error: unknown) =>
            typeof error === "string" && /sealed/i.test(error),
        )
      ) {
        throw new SealedError(path, status);
      }
      if (status >= 500) throw new UnavailableError(path, status);
      if (!response.ok || payload === null) throw new VaultError(path, status);
      return payload as T;
    } finally {
      onLog({
        id: ++nextLogId,
        method,
        path,
        status,
        durationMs: Math.round(performance.now() - start),
        ...examples,
        docLink: docLink(doc),
      });
    }
  }

  async function request<T>(endpoint: string, options: Options): Promise<T> {
    try {
      return await send<T>(endpoint, options);
    } catch (error) {
      if (
        token &&
        onInvalidToken &&
        options.auth !== false &&
        endpoint !== lookupEndpoint &&
        error instanceof PermissionDeniedError
      ) {
        tokenCheck ??= send<Envelope<TokenInfo>>(lookupEndpoint, {
          method: "GET",
          capability: "read",
          doc: "auth",
        })
          .then(
            ({ data }) => {
              if (!(data.ttl > 0)) onInvalidToken();
            },
            (failure: unknown) => {
              if (
                failure instanceof VaultError &&
                (failure.status === 403 || failure.status === 400)
              )
                onInvalidToken();
            },
          )
          .finally(() => {
            tokenCheck = undefined;
          });
        await tokenCheck;
      }
      throw error;
    }
  }

  const read = async <T>(endpoint: string, doc: DocSection) =>
    (
      await request<Envelope<T>>(endpoint, {
        method: "GET",
        capability: "read",
        doc,
      })
    ).data;
  const write = <T>(
    endpoint: string,
    doc: DocSection,
    body: Record<string, unknown>,
    capability: Capability = "update",
    method: "POST" | "PUT" = "POST",
  ) => request<T>(endpoint, { method, capability, doc, body });

  return {
    async sealStatus() {
      const result = await request<{ sealed: boolean }>("sys/seal-status", {
        method: "GET",
        capability: "read",
        doc: "availability",
        auth: false,
      });
      if (result.sealed) throw new SealedError("/v1/sys/seal-status", 200);
      return result;
    },
    async login(username: string, password: string) {
      return (
        await request<{ auth: Auth }>(
          `auth/userpass/login/${segment(username)}`,
          {
            method: "POST",
            capability: "update",
            doc: "auth",
            body: { password },
            auth: false,
          },
        )
      ).auth;
    },
    lookupSelf: () => read<TokenInfo>(lookupEndpoint, "auth"),
    async renewSelf() {
      return (await write<{ auth: Auth }>("auth/token/renew-self", "auth", {}))
        .auth;
    },
    revokeSelf: () => write<void>("auth/token/revoke-self", "auth", {}),
    async list(path: string) {
      const result = await request<Envelope<{ keys: string[] }>>(
        `${kvPath("metadata", path)}/?list=true`,
        { method: "GET", capability: "list", doc: "kv" },
      );
      return result.data.keys;
    },
    metadata: (path: string) =>
      read<SecretMetadata>(kvPath("metadata", path), "kv"),
    async readSecret(path: string, version?: number) {
      return (
        await request<Envelope<SecretVersion>>(
          kvPath("data", path) +
            (version === undefined ? "" : `?version=${version}`),
          {
            method: "GET",
            capability: "read",
            doc: "kv",
            acceptDeletedVersion: true,
          },
        )
      ).data;
    },
    async writeSecret(
      path: string,
      data: SecretData,
      capability: "create" | "update",
      cas: number,
    ) {
      return (
        await write<Envelope<{ version: number }>>(
          kvPath("data", path),
          "kv",
          { data, options: { cas } },
          capability,
        )
      ).data;
    },
    patchMetadata: (
      path: string,
      custom_metadata: { type?: string; title?: string },
    ) =>
      request<void>(kvPath("metadata", path), {
        method: "PATCH",
        capability: "patch",
        doc: "registry",
        body: { custom_metadata },
      }),
    deleteVersion: (path: string, version: number) =>
      write<void>(kvPath("delete", path), "kv", { versions: [version] }),
    undeleteVersion: (path: string, version: number) =>
      write<void>(kvPath("undelete", path), "kv", { versions: [version] }),
    destroyVersion: (path: string, version: number) =>
      write<void>(
        kvPath("destroy", path),
        "kv",
        { versions: [version] },
        "update",
        "PUT",
      ),
    async encrypt(plaintext: string) {
      return (
        await write<Envelope<{ ciphertext: string }>>(
          "transit/encrypt/he4rt-demo",
          "transit",
          { plaintext },
        )
      ).data.ciphertext;
    },
    async decrypt(ciphertext: string) {
      return (
        await write<Envelope<{ plaintext: string }>>(
          "transit/decrypt/he4rt-demo",
          "transit",
          { ciphertext },
        )
      ).data.plaintext;
    },
    async random(bytes: number) {
      return (
        await write<Envelope<{ random_bytes: string }>>(
          `sys/tools/random/${bytes}`,
          "client",
          { format: "base64" },
        )
      ).data.random_bytes;
    },
  };
}

export type VaultClient = ReturnType<typeof createVaultClient>;
