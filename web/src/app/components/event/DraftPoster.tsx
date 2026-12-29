import { type ReactNode, useRef } from "react";
import { useDraft } from "~/context/DraftContext";
import { scanFlyer } from "../../utils/api/events";
import type { Draft } from "../../utils/draft";
import { fillIn, missingOn } from "../../utils/flyer";
import { toPoster } from "../../utils/toJpeg";
import { useUpload } from "../../hooks/useUpload";
import { anotherPoster, type PosterEvent } from "../../utils/poster";
import { quietLink } from "../ui/links";
import Poster from "./Poster";

type Props = {
  draft: Draft;
  /** As it is drawn now. */
  poster: PosterEvent;
  /** Whether to fill in the event from it. */
  isNew: boolean;
  /** In its corner. */
  mark: ReactNode;
  /** Beside it. */
  children: ReactNode;
};

/** The poster as it will be, to change for the host's own or another one of ours. What their own says fills in a new event. */
export default function DraftPoster({ draft, poster, isNew, mark, children }: Props) {
  const { change, writing } = useDraft();
  // It can change while the poster is read.
  const latest = useRef(draft);
  latest.current = draft;

  const read = async (jpeg: Blob, isGone: () => boolean) => {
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

  const { field, choose, isBusy, status } = useUpload({
    label: "Poster",
    scan: read,
    otherwise: "Couldn't open this file. Try a JPEG or PNG.",
  });
  // Its own poster can come once it is an event.
  const canUpload = !draft.find;
  // One that was chosen now is a data URL. An old one can have its old date on it.
  const isOld =
    !!draft.picture &&
    !draft.picture.startsWith("data:") &&
    (isNew || JSON.stringify(draft.when) !== JSON.stringify(writing?.first.when));
  const hasPicture = !!draft.picture && canUpload;

  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-x-4">
      <div>
        <Poster event={poster} mark={mark} />
        <p className="mt-2 flex gap-4">
          {canUpload && (
            <button
              type="button"
              aria-label={isBusy ? undefined : "Upload poster"}
              className={quietLink}
              disabled={isBusy}
              onClick={choose}
            >
              {isBusy ? "Uploading..." : "Upload"}
            </button>
          )}
          {hasPicture ? (
            <button
              type="button"
              aria-label="Remove poster"
              className={quietLink}
              onClick={() => change({ picture: null })}
            >
              Remove
            </button>
          ) : (
            <button
              type="button"
              aria-label="Shuffle poster"
              className={quietLink}
              onClick={() => change({ poster: anotherPoster(poster) })}
            >
              Shuffle
            </button>
          )}
        </p>
        {field}
      </div>
      <div className="min-w-0">{children}</div>
      <div className="col-span-2 [&>p:not(:empty)]:mt-2.5">
        {status}
        {isOld && <p className="text-muted">Check the date on your poster.</p>}
      </div>
    </div>
  );
}
