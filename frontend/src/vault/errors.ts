export type Capability = "read" | "list" | "create" | "update" | "delete";

export class VaultError extends Error {
  constructor(
    public readonly path: string,
    public readonly status: number | null,
  ) {
    super("Vault request failed");
    this.name = new.target.name;
  }
}

export class PermissionDeniedError extends VaultError {
  constructor(
    path: string,
    public readonly capability: Capability,
  ) {
    super(path, 403);
  }
}

export class NotFoundError extends VaultError {}
export class SealedError extends VaultError {}
export class UnavailableError extends VaultError {}
