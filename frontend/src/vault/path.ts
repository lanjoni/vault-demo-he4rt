export const isSecretPath = (path: string) =>
  path
    .split("/")
    .every(
      (part) =>
        /^[\p{L}\p{N}_.-]+$/u.test(part) && part !== "." && part !== "..",
    );
