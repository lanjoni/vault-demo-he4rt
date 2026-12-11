import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { VaultRequestLog } from "./log";
import { useVaultRequests } from "./use-vault-requests";

afterEach(cleanup);

const entry = (id: number): VaultRequestLog => ({
  id,
  method: "GET",
  path: "/v1/secret/data/demo",
  body: null,
  status: 200,
  durationMs: 1,
  curl: "",
  cliEquivalent: "",
  docLink: "",
});

it("keeps the latest 200 completions and drops retired scopes immediately", () => {
  const { result } = renderHook(useVaultRequests);
  const retired = result.current.scope;
  act(() => {
    for (let i = 1; i <= 203; i++) retired.onLog(entry(i));
  });
  expect(result.current.logs.map(({ id }) => id)).toEqual(
    Array.from({ length: 200 }, (_, index) => 203 - index),
  );
  act(() => {
    const current = result.current.reset();
    retired.onLog(entry(204));
    current.onLog(entry(205));
  });
  act(() => retired.onLog(entry(206)));
  expect(result.current.logs).toEqual([entry(205)]);
});
