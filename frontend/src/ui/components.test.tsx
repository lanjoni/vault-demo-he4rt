import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { t } from "../i18n";
import { createVaultClient } from "../vault/client";
import {
  PermissionDeniedError,
  SealedError,
  UnavailableError,
} from "../vault/errors";
import { ErrorCard } from "./common";
import { Login } from "./login";
import { SecretValue } from "./sensitive";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("masks secret values by default and hides them again after 15 seconds", () => {
  vi.useFakeTimers();
  render(<SecretValue label="Chave" value="sensitive-demo-value" sensitive />);
  expect(screen.queryByText("sensitive-demo-value")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Revelar Chave" }));
  expect(screen.getByText("sensitive-demo-value")).toBeTruthy();
  act(() => vi.advanceTimersByTime(15_000));
  expect(screen.queryByText("sensitive-demo-value")).toBeNull();
});

it("shows a policy-specific banner with a capability command and documentation", () => {
  render(
    <ErrorCard
      error={
        new PermissionDeniedError("/v1/secret/data/users/viewer/demo", "create")
      }
    />,
  );
  expect(screen.getByRole("alert").textContent).toContain(t.denied);
  expect(screen.getByText(/create em \/v1\/secret\/data/)).toBeTruthy();
  expect(screen.getByText(/vault token capabilities/).textContent).toContain(
    "$VAULT_TOKEN",
  );
  expect(screen.getByRole("link").getAttribute("href")).toMatch(
    /04-policies\.md#capabilities-e-caminhos$/,
  );
});

it.each([
  [new SealedError("/v1/sys/seal-status", 200), t.sealed],
  [new UnavailableError("/v1/sys/seal-status", null), t.unavailable],
])(
  "distinguishes %s on the login screen and allows a retry",
  async (error, heading) => {
    const client = createVaultClient();
    const probe = vi
      .spyOn(client, "sealStatus")
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce({ sealed: false });
    render(<Login client={client} onLogin={vi.fn()} error={null} />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(heading);
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: t.retry })),
    );
    expect(probe).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  },
);
