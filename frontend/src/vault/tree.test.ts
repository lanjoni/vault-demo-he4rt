import { expect, it, vi } from "vitest";
import { createVaultClient } from "./client";
import { PermissionDeniedError } from "./errors";
import { listTree } from "./tree";

function clientWith(responses: Record<string, [number, unknown]>) {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
    const [status, payload] = responses[String(url)] ?? [404, { errors: [] }];
    return new Response(JSON.stringify(payload), { status });
  });
  return { client: createVaultClient({ fetcher }), fetcher };
}

it("recurses through metadata only and uses names and generic type as fallbacks", async () => {
  const { client, fetcher } = clientWith({
    "/v1/secret/metadata/shared/?list=true": [
      200,
      { data: { keys: ["team/", "orphan"] } },
    ],
    "/v1/secret/metadata/shared/team/?list=true": [
      200,
      { data: { keys: ["wifi", "staging-db", "empty/"] } },
    ],
    "/v1/secret/metadata/shared/team/wifi": [
      200,
      { data: { custom_metadata: { type: "unknown", title: "Wi-Fi" } } },
    ],
    "/v1/secret/metadata/shared/team/staging-db": [
      200,
      { data: { custom_metadata: null } },
    ],
  });
  await expect(listTree(client, "shared")).resolves.toEqual([
    {
      path: "shared/team/staging-db",
      name: "staging-db",
      title: "staging-db",
      type: "generic",
    },
    { path: "shared/team/wifi", name: "wifi", title: "Wi-Fi", type: "generic" },
  ]);
  expect(
    fetcher.mock.calls.every(([url]) =>
      String(url).startsWith("/v1/secret/metadata/"),
    ),
  ).toBe(true);
});

it("does not mistake a denied LIST for an empty tree", async () => {
  const { client } = clientWith({
    "/v1/secret/metadata/users/bob/?list=true": [403, { errors: [] }],
  });
  await expect(listTree(client, "users/bob")).rejects.toBeInstanceOf(
    PermissionDeniedError,
  );
});
