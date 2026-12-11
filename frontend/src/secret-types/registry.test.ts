import { expect, it } from "vitest";
import { resolveTypeId, secretTypes } from ".";

it.each([
  [
    "login",
    { username: "alice", password: "fake", url: "https://example.com" },
    { username: "alice", password: "" },
  ],
  ["apiKey", { service: "demo", key: "fake" }, { service: "demo", key: false }],
  ["note", { content: "example" }, { content: "" }],
  [
    "card",
    {
      holder: "Alice",
      number: "4242 4242 4242 4242",
      expiry: "01/29",
      cvv: "020",
      brand: "demo",
    },
    {
      holder: "Alice",
      number: "4242424242424242",
      expiry: "13/29",
      cvv: "020",
      brand: "demo",
    },
  ],
  [
    "sshKey",
    { privateKey: "fake", publicKey: "fake", passphrase: "test" },
    { privateKey: "fake" },
  ],
  [
    "generic",
    { arbitrary: { tags: ["demo"], ready: true }, version: 2, optional: null },
    { a: undefined },
  ],
] as const)("%s validates its own payload", (type, valid, invalid) => {
  const schema = secretTypes[type].schema;
  expect(schema.safeParse(valid).success).toBe(true);
  expect(schema.safeParse(invalid).success).toBe(false);
});

it("defaults missing and unknown ids safely to generic", () => {
  for (const id of [null, undefined, "unknown", "__proto__"])
    expect(resolveTypeId(id)).toBe("generic");
  expect(resolveTypeId("sshKey")).toBe("sshKey");
});
