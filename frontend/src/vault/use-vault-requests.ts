import { useCallback, useRef, useState } from "react";
import type { VaultRequestLog } from "./log";

const limit = 200;

export function useVaultRequests() {
  const generation = useRef(0);
  const [logs, setLogs] = useState<VaultRequestLog[]>([]);
  const createScope = useCallback((id: number) => {
    const isCurrent = () => generation.current === id;
    return {
      isCurrent,
      onLog(log: VaultRequestLog) {
        if (isCurrent()) {
          setLogs((previous) => [log, ...previous.slice(0, limit - 1)]);
        }
      },
    };
  }, []);
  const [scope, setScope] = useState(() => createScope(0));

  const reset = useCallback(() => {
    const next = createScope(++generation.current);
    setLogs([]);
    setScope(next);
    return next;
  }, [createScope]);

  return { logs, scope, reset };
}
