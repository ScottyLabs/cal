import { useEffect, useRef } from "react";

/** Calls `onNear` once the end of the list is less than a screen away. */
export default function NearEnd({ onNear }: { onNear: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onNear();
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- one observer for as long as the list is there
  }, []);
  return (
    <div aria-hidden className="relative">
      <div ref={ref} className="pointer-events-none absolute bottom-0 h-screen w-px" />
    </div>
  );
}
