import { placeOf, placeText } from "../utils/places";

type Props = {
  location: string;
  /** Of a class. */
  campus?: string;
  /** The page of the event at its source, for a place that is only shown there. */
  sourceUrl?: string;
  /** Text without links for a block of the calendar, and nothing when the place is not known. */
  compact?: boolean;
};

const LINK = "underline decoration-line underline-offset-2 hover:decoration-current";

/** Where an event is, with a link to it and to directions when it is on campus. */
export default function Place({ location, campus, sourceUrl, compact }: Props) {
  if (compact) return placeText(location) || null;

  const { kind, text, href, directions } = placeOf(location, campus);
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
      {directions && (
        <>
          {" "}
          <a
            href={directions}
            target="_blank"
            rel="noopener noreferrer"
            className={`ml-2 whitespace-nowrap ${LINK}`}
            aria-label={`Directions to ${text}`}
          >
            Directions
          </a>
        </>
      )}
    </>
  );
}
