"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useIsSlow } from "~/app/data/useData";

type Toast = { message: string; action?: { label: string; onClick: () => void } };

const ToastContext = createContext<((toast: Toast) => void) | null>(null);

/** One line over the page, for what the screen does not already show: an undo, or a failed change that was reverted. */
export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast must be used within ToastProvider");
  return show;
}

const SHOWN = 6000;

/** It stays while someone is on it, with the pointer or the keyboard. */
function Message({ message, action, onClose }: Toast & { onClose: () => void }) {
  const [isHeld, setIsHeld] = useState(false);
  useEffect(() => {
    if (isHeld) return;
    const timer = setTimeout(onClose, SHOWN);
    return () => clearTimeout(timer);
  }, [isHeld, onClose]);

  return (
    <div
      className="toast pointer-events-auto flex items-center gap-[18px] rounded-control bg-ink px-4 py-[11px] font-medium text-surface shadow-float"
      onMouseEnter={() => setIsHeld(true)}
      onMouseLeave={() => setIsHeld(false)}
      onFocus={() => setIsHeld(true)}
      onBlur={() => setIsHeld(false)}
    >
      <span>{message}</span>
      {action && (
        <button
          type="button"
          className="-my-3 py-3 font-bold underline underline-offset-[3px]"
          onClick={() => {
            action.onClick();
            onClose();
          }}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const isSlow = useIsSlow();
  const [body, setBody] = useState<HTMLElement | null>(null);
  const [number, setNumber] = useState(0);
  const show = useCallback((next: Toast) => {
    setToast(next);
    setNumber((n) => n + 1);
  }, []);
  const close = useCallback(() => setToast(null), []);

  useEffect(() => setBody(document.body), []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {/* Outside the app root, which is inert while a dialog is open. */}
      {body &&
        createPortal(
          <div
            role="status"
            className="pointer-events-none fixed inset-x-2.5 bottom-[26px] z-[60] flex justify-center max-md:bottom-auto max-md:top-2.5"
          >
            {/* The gray shapes of what is on its way say nothing. */}
            {isSlow && !toast && <span className="sr-only">Loading</span>}
            {toast && <Message key={number} {...toast} onClose={close} />}
          </div>,
          body,
        )}
    </ToastContext.Provider>
  );
}
