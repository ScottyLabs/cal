import type { Place as Where } from "../utils/places";

type Props = {
  place: Where;
  /** The page of the event at its source, for a place that is only shown there. */
  sourceUrl?: string;
  /** Says the building and floor under it. The way there is under the drawing, then. */
  isDrawn?: boolean;
};

const LINK = "underline-offset-[3px] hover:underline";

/** Where an event is, with a link to it and to directions when it is on campus. */
export default function Place({ place, sourceUrl, isDrawn }: Props) {
  const { kind, text, href, directions, detail, isInText } = place;
  const link = kind === "source" ? sourceUrl : href;
  return (
    <>
      {link ? (
        <a href={link} target="_blank" rel="noopener noreferrer" className={LINK}>
          {text}
        </a>
      ) : (
        text
      )}
      {isDrawn && detail && <span className="block font-normal text-muted">{detail}</span>}
      {isInText && <span className="block font-normal text-muted">From the description</span>}
      {!isDrawn && directions && (
        <a
          href={directions}
          target="_blank"
          rel="noopener noreferrer"
          className="tap block w-fit font-normal text-muted underline-offset-[3px] hover:text-ink hover:underline"
          aria-label={`Directions to ${text}`}
        >
          Directions
        </a>
      )}
    </>
  );
}
