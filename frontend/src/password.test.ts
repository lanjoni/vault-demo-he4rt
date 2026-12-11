import { expect, it, vi } from "vitest";
import { charsets, generatePassword } from "./password";
import { bytesFromBase64, fromBase64, toBase64 } from "./vault/encoding";

it("rejects biased bytes before applying modulo and obtains more entropy", async () => {
  const source = vi
    .fn<(size: number) => Promise<Uint8Array>>()
    .mockResolvedValueOnce(Uint8Array.of(250, 255, 0, 21, 49))
    .mockResolvedValueOnce(Uint8Array.of(9, 10, 11, 12, 13));
  await expect(generatePassword(8, ["digits"], source)).resolves.toBe(
    "01990123",
  );
  expect(source).toHaveBeenCalledTimes(2);
  expect(source).toHaveBeenCalledWith(64);
});

it("uses browser crypto and emits exactly the requested number of allowed characters", async () => {
  const value = await generatePassword(128, ["uppercase", "symbols"]);
  expect(value).toHaveLength(128);
  expect(
    [...value].every((character) =>
      (charsets.uppercase + charsets.symbols).includes(character),
    ),
  ).toBe(true);
});

it("rejects invalid options and an empty entropy response", async () => {
  for (const length of [0, 7, 8.5, 129])
    await expect(generatePassword(length, ["digits"])).rejects.toThrow(
      RangeError,
    );
  await expect(generatePassword(16, [])).rejects.toThrow(RangeError);
  await expect(
    generatePassword(16, ["digits"], () => new Uint8Array()),
  ).rejects.toThrow(RangeError);
});

it("round trips Unicode text as UTF-8 Base64, not as Latin-1", () => {
  expect(toBase64("café ☕")).toBe("Y2Fmw6kg4piV");
  expect(fromBase64("Y2Fmw6kg4piV")).toBe("café ☕");
  expect([...bytesFromBase64("AP8=")]).toEqual([0, 255]);
});
