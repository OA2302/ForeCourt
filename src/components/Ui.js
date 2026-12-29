import { useState, useEffect, useCallback, useRef, useId } from 'react';
import { IClose } from './Icons';

/* ── Toast ───────────────────────────────────────────────────────────────── */
let push = () => {};

/** Keep customer-facing errors useful without exposing raw database internals. */
export function friendlyError(value, fallback = 'Something went wrong. Please try again.') {
  const raw = typeof value === 'string' ? value : value?.message;
  const message = String(raw || '').trim();
  const lower = message.toLowerCase();
  if (!message) return fallback;
  if (/failed to fetch|fetch failed|networkerror|network request failed|load failed/.test(lower)) return 'Connection problem. Check your internet, then check the payment status before trying again.';
  if (/timeout|timed out|aborterror/.test(lower)) return 'The request took too long. Check the current status before trying again.';
  if (/jwt expired|invalid jwt|session.*expired|refresh token/.test(lower)) return 'Your session has expired. Sign in again and retry.';
  if (/row.level security|permission denied|not allowed|insufficient privilege|violates.*policy/.test(lower)) return 'You do not have permission to do that. Check that you are signed in to the correct dealership account.';
  if (/pgrst\d+|postgrest|postgres|sqlstate|duplicate key|\b23505\b/.test(lower)) {
    return /duplicate key|\b23505\b/.test(lower) ? 'This action may already have been processed. Refresh and check before trying again.' : 'We could not save that information. Please try again, and contact support if it continues.';
  }
  if (/edge function returned a non.2xx|functionshttperror|functionsfetcherror|functionsrelayerror/.test(lower)) return 'The service could not complete that request. Check its status before retrying.';
  return message;
}

export const toast = (message, kind = 'info') => push({
  id: Date.now() + Math.random(),
  message: kind === 'error' ? friendlyError(message) : String(message ?? ''),
  kind,
});

export function ToastHost() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    push = (t) => {
      setItems((p) => [...p, t]);
      setTimeout(() => setItems((p) => p.filter((x) => x.id !== t.id)), 3800);
    };
    return () => { push = () => {}; };
  }, []);
  if (!items.length) return null;
  return (
    <div className="toasts">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`} role={t.kind === "error" ? "alert" : "status"} aria-live={t.kind === "error" ? "assertive" : "polite"}>
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}

/* ── Modal ───────────────────────────────────────────────────────────────── */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * `onClose` may be left out while something can't be interrupted (a payment
 * being made): then there is no close button, and Escape and the backdrop do
 * nothing, rather than calling a function that isn't there. `closeOnBackdrop`
 * false keeps a stray tap outside from closing a screen someone is waiting on.
 */
export function Modal({ title, subtitle, onClose, children, footer, wide, closeOnBackdrop = true }) {
  const titleId = useId();
  const box = useRef(null);

  // Focus moves into the dialog when it opens and back where it was after.
  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus({ preventScroll: true });
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
      if (before && typeof before.focus === 'function' && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const h = (e) => {
      if (e.key === 'Escape' && onClose) { onClose(); return; }
      // Tab stays inside the dialog.
      if (e.key !== 'Tab' || !box.current) return;
      const items = [...box.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  return (
    <div className="overlay" onClick={onClose && closeOnBackdrop ? onClose : undefined}>
      <div
        ref={box} tabIndex={-1} className="modal" style={wide ? { maxWidth: 720 } : undefined}
        onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby={titleId}
      >
        <div className="modal-hd">
          <div>
            <div className="modal-title" id={titleId}>{title}</div>
            {subtitle && <div className="modal-sub">{subtitle}</div>}
          </div>
          {onClose && <button type="button" className="x-btn" onClick={onClose} aria-label="Close"><IClose /></button>}
        </div>
        <div className="modal-bd">{children}</div>
        {footer && <div className="modal-ft">{footer}</div>}
      </div>
    </div>
  );
}

/* ── Confirm ─────────────────────────────────────────────────────────────── */
/**
 * `confirmDisabled` is for the changes big enough to ask someone to prove
 * they meant it — typing the name of the thing they are about to rename or
 * delete — by keeping the button dead until they have.
 */
export function Confirm({ title, message, confirmLabel = 'Delete', confirmDisabled = false, onConfirm, onCancel }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { await onConfirm(); } finally { setBusy(false); }
  };
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          <button className="btn btn-ghost grow" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="btn btn-danger grow" onClick={run} disabled={busy || confirmDisabled}>
            {busy ? <span className="spinner" style={{ width: 14, height: 14 }} /> : confirmLabel}
          </button>
        </>
      }
    >
      <div style={{ fontSize: 14, color: 'var(--ink-2)' }}>{message}</div>
    </Modal>
  );
}

/* ── Small pieces ────────────────────────────────────────────────────────── */
export const Spinner = ({ size = 20 }) => <span className="spinner" style={{ width: size, height: size }} />;

export const Loading = ({ label = 'Loading…' }) => (
  <div className="empty"><Spinner size={24} /><div className="empty-msg" style={{ marginTop: 10 }}>{label}</div></div>
);

export const Empty = ({ icon = '📭', title, message, action }) => (
  <div className="empty">
    <div className="empty-icon">{icon}</div>
    <div className="empty-title">{title}</div>
    {message && <div className="empty-msg">{message}</div>}
    {action && <div style={{ marginTop: 14 }}>{action}</div>}
  </div>
);

export function Field({ label, error, hint, children }) {
  return (
    <div className="field">
      {label && <label className="label">{label}</label>}
      {children}
      {error ? <span className="err">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

/** Text/number input bound to a form object — kept out of render so it never remounts. */
export function Input({ form, set, name, label, type = 'text', placeholder, hint, errors = {}, disabled, ...rest }) {
  return (
    <Field label={label} error={errors[name]} hint={hint}>
      <input
        className={`input${errors[name] ? ' bad' : ''}`}
        type={type}
        value={form[name] ?? ''}
        onChange={(e) => set(name, type === 'number' ? e.target.value : e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        {...rest}
      />
    </Field>
  );
}

export function Select({ form, set, name, label, options, hint, errors = {}, disabled }) {
  return (
    <Field label={label} error={errors[name]} hint={hint}>
      <select className="input" value={form[name] ?? ''} onChange={(e) => set(name, e.target.value)} disabled={disabled}>
        {options.map((o) => {
          const value = typeof o === 'string' ? o : o.value;
          const text = typeof o === 'string' ? o : o.label;
          return <option key={value} value={value}>{text}</option>;
        })}
      </select>
    </Field>
  );
}

/** Debounced callback that stays stable across renders. */
export function useDebounced(fn, ms = 400) {
  const timer = useRef(null);
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => () => clearTimeout(timer.current), []);
  return useCallback((...args) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => latest.current(...args), ms);
  }, [ms]);
}
