// Small reusable confirm/cancel dialog used for actions that need a
// deliberate "are you sure" step (e.g. applying a stock adjustment)
// instead of taking effect immediately on blur/Enter.
import { useEffect, useRef } from "react";

export default function ConfirmDialog({
  title,
  message,
  cancelLabel,
  okLabel,
  onCancel,
  onConfirm,
}) {
  const okRef = useRef(null);

  // Keyboard: Enter = OK, Escape = Cancel (like a native dialog). The OK button
  // also takes focus, so Enter works even if nothing else is listening. A held
  // key (repeat) is ignored so the Enter that opened the dialog can't also
  // confirm it, and Enter on the Cancel button still cancels (native click).
  // Focus OK a moment after opening. Doing it instantly would let the very
  // Enter key press that opened the dialog "click" the freshly focused button.
  useEffect(() => {
    const id = setTimeout(() => okRef.current?.focus(), 120);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    // The Enter that OPENED this dialog is still travelling up the page when we
    // start listening; ignore any key event created before the dialog existed.
    const since = performance.now();
    function onKey(e) {
      if (e.repeat || e.timeStamp < since) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      } else if (e.key === "Enter" && e.target?.tagName !== "BUTTON") {
        e.preventDefault();
        onConfirm();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel, onConfirm]);

  return (
    <div
      className="confirm-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
    >
      <div className="confirm-panel" onClick={(e) => e.stopPropagation()}>
        {title && <h3 className="confirm-title serif">{title}</h3>}
        {message && <p className="confirm-message">{message}</p>}
        <div className="confirm-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm confirm-cancel-btn"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            ref={okRef}
            className="btn btn-solid btn-sm confirm-ok-btn"
            onClick={onConfirm}
          >
            {okLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
