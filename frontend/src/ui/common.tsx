import { AlertTriangle, Check, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { docLink } from "../docs/links";
import { t } from "../i18n";
import {
  NotFoundError,
  PermissionDeniedError,
  SealedError,
  UnavailableError,
  VaultError,
} from "../vault/errors";
import { capabilityCommand } from "../vault/log";

export function ErrorCard({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry?: () => void;
}) {
  if (!error) return null;
  if (error instanceof PermissionDeniedError) {
    return (
      <div className="message danger denial" role="alert">
        <strong>
          <AlertTriangle size={18} />
          {t.denied}
        </strong>
        <p>{t.deniedMessage(error.capability, error.path)}</p>
        <p>{t.capabilities}</p>
        <pre>{capabilityCommand(error.path)}</pre>
        <a href={docLink("policies")} target="_blank" rel="noreferrer">
          {t.deniedDocs}
        </a>
      </div>
    );
  }
  const [heading, detail] =
    error instanceof SealedError
      ? [t.sealed, t.sealedHint]
      : error instanceof UnavailableError
        ? [t.unavailable, t.unavailableHint]
        : error instanceof NotFoundError
          ? [t.notFound, null]
          : error instanceof VaultError && error.status === 400
            ? [t.error, t.verifyInput]
            : [typeof error === "string" ? error : t.error, null];
  return (
    <div className="message danger" role="alert">
      <strong>
        <AlertTriangle size={18} />
        {heading}
      </strong>
      {detail && <p>{detail}</p>}
      {onRetry && (
        <button type="button" onClick={onRetry}>
          {t.retry}
        </button>
      )}
    </div>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="message success" role="status">
      <Check size={18} />
      {children}
    </div>
  );
}

export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="split">
        <h2>{title}</h2>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label={t.close}
        >
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function useAutoHide(ms = 15_000) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => setVisible(false), ms);
    return () => window.clearTimeout(timer);
  }, [visible, ms]);
  return [visible, setVisible] as const;
}
