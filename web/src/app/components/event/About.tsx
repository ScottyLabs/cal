// Brackets are part of it in pairs, as in https://en.wikipedia.org/wiki/Fold_(paper).
const LINK = /(https?:\/\/(?:\([^\s<>"()]*\)|[^\s<>"()])*(?:\([^\s<>"()]*\)|[^\s<>".,;:!?()\]]))/i;

/** What someone wrote, with its links. */
export default function About({ text, isPage }: { text: string; isPage: boolean }) {
  return (
    <p
      className={`whitespace-pre-line break-words text-muted [text-wrap:pretty] ${isPage ? "text-15 leading-[23px]" : "text-14 leading-5"}`}
    >
      {text.split(LINK).map((part, i) =>
        // Every other part is what the expression caught.
        i % 2 ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-current"
          >
            {part.replace(/^https?:\/\/(www\.)?/i, "")}
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}
