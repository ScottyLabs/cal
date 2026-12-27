import { useRef } from "react";
import { useDraft } from "~/context/DraftContext";
import { scanFlyer } from "../../utils/api/events";
import type { Draft } from "../../utils/draft";
import { fillIn, missingOn } from "../../utils/flyer";
import ScanButton from "../ScanButton";

/** Fills in the event from a picture of its flyer. */
export default function ScanFlyer({ draft }: { draft: Draft }) {
  const { change } = useDraft();
  // It can change during a scan.
  const latest = useRef(draft);
  latest.current = draft;

  const scan = async (jpeg: Blob, isGone: () => boolean) => {
    const flyer = await scanFlyer(jpeg);
    // By now another event can be open.
    if (isGone()) return "";
    change(fillIn(latest.current, flyer));
    const missing = missingOn(flyer);
    return missing ? `No ${missing} on the flyer. Add it below.` : "Check the details below.";
  };

  return (
    <ScanButton
      label="Flyer"
      scan={scan}
      reasons={{ 422: "Couldn't find an event in this picture." }}
      otherwise="Couldn't scan the flyer. Try again."
    >
      Scan flyer
    </ScanButton>
  );
}
