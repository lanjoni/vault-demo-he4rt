import { Copy, Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { t } from "../i18n";
import { useAutoHide } from "./common";

export function SecretValue({
  label,
  value,
  sensitive,
}: {
  label: string;
  value: string;
  sensitive?: boolean;
}) {
  const [visible, setVisible] = useAutoHide();
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(""), 6_000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback(t.copied);
    } catch {
      setFeedback(t.copyFailed);
    }
  }
  const ToggleIcon = visible ? EyeOff : Eye;

  return (
    <div className="value-row">
      <div className="value-content">
        <div className="field-label">{label}</div>
        <div className="secret-value">
          {sensitive && !visible ? "••••••••••••" : value || "—"}
        </div>
      </div>
      <div className="actions">
        {sensitive && (
          <button
            type="button"
            className="icon-button"
            onClick={() => setVisible(!visible)}
            aria-label={`${visible ? t.hide : t.reveal} ${label}`}
          >
            <ToggleIcon size={17} />
          </button>
        )}
        <button
          type="button"
          className="icon-button"
          aria-label={`${t.copy} ${label}`}
          onClick={() => void copy()}
        >
          <Copy size={17} />
        </button>
      </div>
      {feedback && (
        <div className="copy-feedback" role="status">
          {feedback}
        </div>
      )}
    </div>
  );
}

export function SecretInput({
  id,
  label,
  value,
  onChange,
  sensitive,
  multiline,
  invalid,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  sensitive?: boolean;
  multiline?: boolean;
  invalid?: boolean;
}) {
  const [visible, setVisible] = useAutoHide();
  const ToggleIcon = visible ? EyeOff : Eye;
  const common = {
    id,
    value,
    "aria-invalid": invalid || undefined,
    autoComplete: "off",
    spellCheck: false,
  };
  return (
    <div className="input-with-action">
      {multiline && (!sensitive || visible) ? (
        <textarea
          {...common}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      ) : (
        <input
          {...common}
          type={sensitive && !visible ? "password" : "text"}
          readOnly={sensitive && multiline}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      )}
      {sensitive && (
        <button
          type="button"
          className="icon-button"
          onClick={() => setVisible(!visible)}
          aria-label={`${visible ? t.hide : t.reveal} ${label}`}
        >
          <ToggleIcon size={17} />
        </button>
      )}
    </div>
  );
}
