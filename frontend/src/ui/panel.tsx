import { Braces, ExternalLink, Terminal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import type { VaultRequestLog } from "../vault/log";

export function RequestPanel({
  logs,
  onClose,
}: {
  logs: VaultRequestLog[];
  onClose: () => void;
}) {
  const [modal, setModal] = useState(
    () => window.matchMedia("(max-width: 1050px)").matches,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 1050px)");
    const sync = () => setModal(query.matches);
    query.addEventListener("change", sync);
    sync();
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const element = modal ? dialog.current : null;
    element?.showModal();
    closeButton.current?.focus();
    return () => element?.close();
  }, [modal]);

  function close() {
    dialog.current?.close();
    onClose();
  }

  const content = (
    <>
      <header className="split">
        <div>
          <div className="eyebrow">
            <Terminal size={15} />
            {t.how}
          </div>
          <h2>{t.howHeading}</h2>
        </div>
        <button
          ref={closeButton}
          type="button"
          className="icon-button"
          onClick={close}
          aria-label={t.close}
        >
          <X size={18} />
        </button>
      </header>
      <p className="muted">{t.howIntro}</p>
      {!logs.length && <p className="muted">{t.howEmpty}</p>}
      <div className="request-list">
        {logs.map((log) => (
          <details className="request" key={log.id}>
            <summary>
              <span className="method">{log.method}</span>
              <code>{log.path}</code>
              <span
                className={
                  log.status !== null && log.status < 400
                    ? "http ok"
                    : "http bad"
                }
              >
                {log.status ?? t.howNoStatus}
              </span>
              <span className="muted">{log.durationMs} ms</span>
            </summary>
            <div className="request-body">
              <div className="field-label">
                <Braces size={14} />
                {t.howRequest}
              </div>
              <pre>
                {log.body ? JSON.stringify(log.body, null, 2) : t.howNoBody}
              </pre>
              <div className="field-label">curl</div>
              <pre>{log.curl}</pre>
              <div className="field-label">Vault CLI</div>
              <pre>{log.cliEquivalent}</pre>
              <a href={log.docLink} target="_blank" rel="noreferrer">
                {t.showDocs}
                <ExternalLink size={13} />
              </a>
            </div>
          </details>
        ))}
      </div>
    </>
  );

  return modal ? (
    <dialog
      className="request-panel request-modal"
      ref={dialog}
      aria-label={t.how}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      {content}
    </dialog>
  ) : (
    <aside className="request-panel" aria-label={t.how}>
      {content}
    </aside>
  );
}
