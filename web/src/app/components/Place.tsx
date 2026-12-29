import type { Place as Where } from "../utils/places";
import { nameLink, quietLink } from "./ui/links";

type Props = {
  place: Where;
  /** The page of the event at its source, for a place that is only shown there. */
  sourceUrl?: string;
  /** Says the building and floor under it. */
  isDrawn?: boolean;
};

/** Where an event is, with a link to it and to directions when it is on campus. */
export default function Place({ place, sourceUrl, isDrawn }: Props) {
  const { kind, text, href, directions, detail, isInText } = place;
  const link = kind === "source" ? sourceUrl : href;
  return (
    <>
      <span className="flex items-start gap-3">
        <span className="min-w-0 flex-1">
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" className={`${nameLink} tap`}>
              {text}
            </a>
          ) : (
            text
          )}
        </span>
        {directions && (
          <a
            href={directions}
            target="_blank"
            rel="noopener noreferrer"
            className={`${quietLink} flex-shrink-0`}
            aria-label={`Directions to ${text}`}
          >
            Directions
          </a>
        )}
      </span>
      {isDrawn && detail && <span className="block font-normal text-muted">{detail}</span>}
      {isInText && <span className="block font-normal text-muted">From the description</span>}
    </>
  );
}
