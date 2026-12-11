import { useCallback, useState } from "react";
import type { VaultRequestLog } from "./log";

export function useVaultRequests() {
  const [logs, setLogs] = useState<VaultRequestLog[]>([]);
  const onLog = useCallback(
    (log: VaultRequestLog) => setLogs((previous) => [log, ...previous]),
    [],
  );
  return { logs, onLog };
}
