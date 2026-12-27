import { type ChangeEvent, useRef, useState } from "react";
import { useDraft } from "~/context/DraftContext";
import { statusOf } from "../../utils/api/api";
import { scanFlyer } from "../../utils/api/events";
import type { Draft } from "../../utils/draft";
import { fillIn, missingOn, toJpeg } from "../../utils/flyer";
import Button from "../ui/Button";

const REASONS: Record<number, string> = {
  422: "Couldn't find an event in this picture.",
  429: "You've reached the limit of 20 scans a day.",
};

/** Fills in the event from a picture of its flyer. */
export default function ScanFlyer({ draft }: { draft: Draft }) {
  const { change } = useDraft();
  const input = useRef<HTMLInputElement>(null);
  // It can change during a scan.
  const latest = useRef(draft);
  latest.current = draft;
  const [status, setStatus] = useState<"scanning" | { says: string; isProblem?: boolean }>();

  const scan = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // The same picture can be chosen again.
    e.target.value = "";
    if (!file) return;
    setStatus("scanning");
    let jpeg: Blob;
    try {
      jpeg = await toJpeg(file);
    } catch (error) {
      console.error("Failed to open the picture", error);
      setStatus({ says: "Couldn't open this file. Try a JPEG or PNG.", isProblem: true });
      return;
    }
    try {
      const flyer = await scanFlyer(jpeg);
      change(fillIn(latest.current, flyer));
      const missing = missingOn(flyer);
      setStatus({
        says: missing ? `No ${missing} on the flyer. Add it below.` : "Check the details below.",
      });
    } catch (error) {
      console.error("Failed to scan the flyer", error);
      const reason = REASONS[statusOf(error) ?? 0] ?? "Couldn't scan the flyer. Try again.";
      setStatus({ says: reason, isProblem: true });
    }
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label="Flyer"
        className="hidden"
        onChange={(e) => void scan(e)}
      />
      <Button
        variant="outline"
        className="whitespace-nowrap"
        disabled={status === "scanning"}
        onClick={() => input.current?.click()}
      >
        {status === "scanning" ? "Scanning..." : "Scan flyer"}
      </Button>
      <p
        role="status"
        className={typeof status === "object" && status.isProblem ? "text-now" : "text-muted"}
      >
        {typeof status === "object" && status.says}
      </p>
    </>
  );
}
