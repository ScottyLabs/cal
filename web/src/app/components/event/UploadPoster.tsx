import { useRef } from "react";
import { useDraft } from "~/context/DraftContext";
import { scanFlyer } from "../../utils/api/events";
import type { Draft } from "../../utils/draft";
import { fillIn, missingOn } from "../../utils/flyer";
import { toPoster } from "../../utils/toJpeg";
import ScanButton from "../ScanButton";

type Props = { draft: Draft; /** Whether to fill in the event from it. */ isNew: boolean };

/** The host's own poster. What it says fills in a new event. */
export default function UploadPoster({ draft, isNew }: Props) {
  const { change } = useDraft();
  // It can change while the poster is read.
  const latest = useRef(draft);
  latest.current = draft;

  const upload = async (jpeg: Blob, isGone: () => boolean) => {
    const picture = await toPoster(jpeg);
    // By now another event can be open.
    if (isGone()) return "";
    change({ picture });
    // What someone wrote is not to be changed by a picture.
    if (!isNew || latest.current.title.trim()) return "";
    try {
      const flyer = await scanFlyer(jpeg);
      if (isGone()) return "";
      change(fillIn(latest.current, flyer));
      const missing = missingOn(flyer);
      return missing
        ? `Couldn't find a ${missing} on the poster. Add it below.`
        : "Filled in from your poster. Check the details below.";
    } catch (error) {
      // It is still their poster.
      console.error("Failed to read the poster", error);
      return "Couldn't read the poster. Add the details below.";
    }
  };

  return (
    <ScanButton
      label="Poster"
      scan={upload}
      reasons={{}}
      otherwise="Couldn't open this file. Try a JPEG or PNG."
    >
      Upload poster
    </ScanButton>
  );
}
