"use client";

import { type ReactNode, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAwake } from "../../hooks/useAwake";
import { useIsTouched } from "../../hooks/useIsTouched";
import "~/styles/controls.css";

type Props = {
  /** Where Escape and "Close" lead. */
  back: string;
  /** In place of "Close". */
  instead?: ReactNode;
  /** A button beside that. */
  more?: ReactNode;
  children: ReactNode;
};

/** A page that is a screen of its own and stays on. Its buttons are gone when nobody moves the mouse. */
export default function WholeScreen({ back, instead, more, children }: Props) {
  const router = useRouter();
  const isTouched = useIsTouched();
  useAwake();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // In full screen the browser takes the first one for itself, and a dialog closes by it.
      if (e.key === "Escape" && !document.querySelector("[role=dialog]")) router.push(back);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [router, back]);

  useEffect(
    () => () => {
      if (document.fullscreenElement) void document.exitFullscreen();
    },
    [],
  );

  return (
    <div className={`relative h-full ${isTouched ? "" : "cursor-none"}`}>
      {children}
      <div className={`controls ${isTouched ? "" : "is-idle"}`}>
        {/* An iPhone has none. */}
        {document.fullscreenEnabled && (
          <button
            type="button"
            onClick={() =>
              void (document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen())
            }
          >
            Full screen
          </button>
        )}
        {instead || (
          <button type="button" onClick={() => router.push(back)}>
            Close
          </button>
        )}
        {more}
      </div>
    </div>
  );
}
