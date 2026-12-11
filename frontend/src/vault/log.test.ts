import { describe, expect, it } from "vitest";
import { capabilityCommand, commands, redactBody, redacted } from "./log";

describe("request examples", () => {
  it.each([
    { password: "hidden" },
    { custom_metadata: { title: "hidden", type: "hidden", extra: "hidden" } },
    {
      data: {
        "hidden-key": "hidden",
        unknown: ["hidden", { "hidden-buried-key": "hidden" }],
      },
      options: { cas: 1, other: "hidden" },
    },
    { plaintext: "hidden", token: "hidden" },
    { ciphertext: "hidden" },
    { namespace: "hidden", token: "hidden", unaudited: { data: "hidden" } },
    { versions: ["hidden"] },
  ])("hides secret names and values in the log and both commands", (body) => {
    const safe = redactBody(body);
    const examples = commands(
      "POST",
      "/v1/secret/data/users/alice/path",
      body,
      true,
    );
    const result = JSON.stringify({ safe, ...examples });
    expect(result).not.toContain("hidden");
    expect(result).toContain(redacted);
    expect(result).toContain("$VAULT_TOKEN");
  });

  it("retains only allowlisted control inputs and makes a copy of version numbers", () => {
    expect(redactBody()).toBeNull();
    expect(redactBody({})).toEqual({});
    const versions = [1, 2];
    const safe = redactBody({ versions, token: "not rendered" });
    versions.push(3);
    expect(safe).toEqual({ versions: [1, 2] });
    expect(redactBody({ format: "base64" })).toEqual({ format: "base64" });
  });

  it("uses shell placeholders and selects the matching CLI verbs", () => {
    const path = "/v1/secret/metadata/users/alice/";
    expect(commands("GET", `${path}?list=true`, null, true)).toEqual({
      body: null,
      curl: `curl -sS -X GET -H "X-Vault-Token: $VAULT_TOKEN" "$VAULT_ADDR"'${path}?list=true'`,
      cliEquivalent: `VAULT_TOKEN="$VAULT_TOKEN" vault list 'secret/metadata/users/alice/'`,
    });
    expect(
      commands(
        "GET",
        "/v1/secret/data/users/alice/caf%C3%A9?version=2",
        null,
        true,
      ).cliEquivalent,
    ).toBe(
      `VAULT_TOKEN="$VAULT_TOKEN" vault read -format=json 'secret/data/users/alice/café' 'version=2'`,
    );
    expect(
      commands("GET", "/v1/sys/seal-status", null, false).cliEquivalent,
    ).toBe("vault status -format=json");
    expect(
      commands("POST", "/v1/auth/token/renew-self", {}, true).cliEquivalent,
    ).toContain("vault write -force");
  });

  it("shows a redacted merge patch as curl and Vault CLI", () => {
    const example = commands(
      "PATCH",
      "/v1/secret/metadata/example",
      { custom_metadata: { title: "private title" } },
      true,
    );
    expect(example.curl).toContain("application/merge-patch+json");
    expect(example.cliEquivalent).toContain(
      "vault patch 'secret/metadata/example' -",
    );
    expect(JSON.stringify(example)).not.toContain("private title");
  });

  it("uses unauthed login with redacted JSON and escapes shell metacharacters", () => {
    const path = "/v1/auth/userpass/login/demo'a";
    const generated = commands(
      "POST",
      path,
      redactBody({ password: "never in examples" }),
      false,
    );
    expect(generated.curl).not.toContain("X-Vault-Token");
    expect(generated.cliEquivalent).toContain(
      `printf '%s' '{"password":"[REDACTED]"}' | vault write`,
    );
    const escaped = "'demo'\\''a'";
    expect(generated.cliEquivalent).toContain(
      `'auth/userpass/login/${escaped.slice(1)}`,
    );
    expect(generated.curl).toContain(
      `'/v1/auth/userpass/login/${escaped.slice(1)}`,
    );
    expect(capabilityCommand("/v1/secret/data/a'$(echo)?version=3")).toBe(
      `VAULT_TOKEN="$VAULT_TOKEN" vault token capabilities 'secret/data/a'\\''$(echo)'`,
    );
  });
});
