export const bytesFromBase64 = (value: string) =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
export const toBase64 = (value: string) =>
  btoa(
    Array.from(new TextEncoder().encode(value), (byte) =>
      String.fromCharCode(byte),
    ).join(""),
  );
export const fromBase64 = (value: string) =>
  new TextDecoder("utf-8", { fatal: true }).decode(bytesFromBase64(value));
