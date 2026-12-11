export type Method = "GET" | "PATCH" | "POST" | "PUT";
export const jsonContentType = (method: Method) =>
  method === "PATCH" ? "application/merge-patch+json" : "application/json";
export type VaultRequestLog = {
  id: number;
  method: Method;
  path: string;
  body: Record<string, unknown> | null;
  status: number | null;
  durationMs: number;
  curl: string;
  cliEquivalent: string;
  docLink: string;
};

export const redacted = "[REDACTED]";

export function redactBody(body?: Record<string, unknown>) {
  if (!body) return null;
  if (Object.keys(body).length === 0) return {};
  if (Object.hasOwn(body, "data")) {
    const cas = (body.options as { cas?: unknown } | undefined)?.cas;
    const data = { [redacted]: redacted };
    return typeof cas === "number" && Number.isSafeInteger(cas) && cas >= 0
      ? { data, options: { cas } }
      : { data };
  }
  if (Object.hasOwn(body, "custom_metadata"))
    return { custom_metadata: { type: redacted, title: redacted } };
  if (Object.hasOwn(body, "password")) return { password: redacted };
  if (Object.hasOwn(body, "ciphertext")) return { ciphertext: redacted };
  if (Object.hasOwn(body, "plaintext")) return { plaintext: redacted };
  if (
    Object.hasOwn(body, "versions") &&
    Array.isArray(body.versions) &&
    body.versions.every((n) => Number.isSafeInteger(n) && n > 0)
  ) {
    return { versions: [...body.versions] };
  }
  if (body.format === "base64") return { format: "base64" };
  return { [redacted]: redacted };
}

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
const cliToken = 'VAULT_TOKEN="$VAULT_TOKEN"';

export function capabilityCommand(path: string) {
  return (
    cliToken +
    " vault token capabilities " +
    quote(decodeURIComponent(path.split("?")[0]?.replace(/^\/v1\//, "") ?? ""))
  );
}

export function commands(
  method: Method,
  path: string,
  body: Record<string, unknown> | null,
  authenticated: boolean,
) {
  const apiPath = path.slice("/v1/".length);
  const [encodedEndpoint = "", query] = apiPath.split("?");
  const endpoint = decodeURIComponent(encodedEndpoint);
  const safeBody = redactBody(body ?? undefined);
  const json = safeBody ? quote(JSON.stringify(safeBody)) : "";
  const curl = [
    "curl -sS -X",
    method,
    authenticated ? '-H "X-Vault-Token: $VAULT_TOKEN"' : "",
    safeBody
      ? `-H 'Content-Type: ${jsonContentType(method)}' --data ${json}`
      : "",
    `"$VAULT_ADDR"${quote(path)}`,
  ]
    .filter(Boolean)
    .join(" ");
  const prefix = authenticated ? `${cliToken} vault` : "vault";
  let cliEquivalent: string;
  switch (method) {
    case "GET": {
      const params = new URLSearchParams(query);
      const version = params.get("version");
      if (params.get("list") === "true")
        cliEquivalent = `${prefix} list ${quote(endpoint)}`;
      else if (endpoint === "sys/seal-status")
        cliEquivalent = "vault status -format=json";
      else
        cliEquivalent = `${prefix} read -format=json ${quote(endpoint)}${version ? ` ${quote(`version=${version}`)}` : ""}`;
      break;
    }
    case "PATCH":
      cliEquivalent = `printf '%s' ${json} | ${prefix} patch ${quote(endpoint)} -`;
      break;
    default:
      cliEquivalent =
        json && Object.keys(safeBody ?? {}).length
          ? "printf '%s' " +
            json +
            " | " +
            prefix +
            " write " +
            quote(endpoint) +
            " -"
          : `${prefix} write -force ${quote(endpoint)}`;
  }
  return { body: safeBody, curl, cliEquivalent };
}
