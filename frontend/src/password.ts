export const charsets = {
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?",
};

export type Charset = keyof typeof charsets;
export type Entropy = (size: number) => Uint8Array | Promise<Uint8Array>;

export async function generatePassword(
  length: number,
  selected: readonly Charset[],
  entropy: Entropy = (size) => crypto.getRandomValues(new Uint8Array(size)),
): Promise<string> {
  const alphabet = [...new Set(selected)].map((set) => charsets[set]).join("");
  if (!Number.isInteger(length) || length < 8 || length > 128 || !alphabet)
    throw new RangeError("Invalid password options");
  const limit = 256 - (256 % alphabet.length);
  let output = "";
  while (output.length < length) {
    const bytes = await entropy(64);
    if (!bytes.length) throw new RangeError("No entropy returned");
    for (const byte of bytes) {
      if (byte < limit) output += alphabet[byte % alphabet.length];
      if (output.length === length) break;
    }
  }
  return output;
}
