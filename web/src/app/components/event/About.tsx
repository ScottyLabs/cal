const LINK = /(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]])/i;

/** What someone wrote, with its links. */
export default function About({ text }: { text: string }) {
  return (
    <p className="event-text whitespace-pre-line break-words text-muted">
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
