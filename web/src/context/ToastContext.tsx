"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Toast = { message: string; action?: { label: string; onClick: () => void } };

const ToastContext = createContext<((toast: Toast) => void) | null>(null);

/** One line over the page, for what the screen does not already show: an undo, or a failed change that was reverted. */
export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast must be used within ToastProvider");
  return show;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [body, setBody] = useState<HTMLElement | null>(null);
  const show = useCallback((next: Toast) => setToast(next), []);

  useEffect(() => setBody(document.body), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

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
            {toast && (
              <div className="toast pointer-events-auto flex items-center gap-[18px] rounded-[7px] bg-[#16171a] px-4 py-[11px] font-medium text-white shadow-float">
                <span>{toast.message}</span>
                {toast.action && (
                  <button
                    type="button"
                    className="-my-3 py-3 font-bold underline underline-offset-[3px]"
                    onClick={() => {
                      toast.action?.onClick();
                      setToast(null);
                    }}
                  >
                    {toast.action.label}
                  </button>
                )}
              </div>
            )}
          </div>,
          body,
        )}
    </ToastContext.Provider>
  );
}
