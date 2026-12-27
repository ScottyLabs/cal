import { placeOf, placeText } from "../utils/places";

type Props = {
  location: string;
  /** Of a class. */
  campus?: string;
  /** The page of the event at its source, for a place that is only shown there. */
  sourceUrl?: string;
  /** Text without links for a block of the calendar, and nothing when the place is not known. */
  compact?: boolean;
  /** Says the building and floor under it. The way there is under the drawing, then. */
  isDrawn?: boolean;
};

const LINK = "underline-offset-[3px] hover:underline";

/** Where an event is, with a link to it and to directions when it is on campus. */
export default function Place({ location, campus, sourceUrl, compact, isDrawn }: Props) {
  if (compact) return placeText(location) || null;

  const { kind, text, href, directions, detail } = placeOf(location, campus);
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
