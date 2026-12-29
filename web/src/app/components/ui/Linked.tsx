import { textLink } from "./links";

// Brackets are part of it in pairs, as in https://en.wikipedia.org/wiki/Fold_(paper).
const LINK = /(https?:\/\/(?:\([^\s<>"()]*\)|[^\s<>"()])*(?:\([^\s<>"()]*\)|[^\s<>".,;:!?()\]]))/i;

/** What someone wrote, with its links. */
export default function Linked({ text }: { text: string }) {
  return text.split(LINK).map((part, i) =>
    // Every other part is what the expression caught.
    i % 2 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className={textLink}>
        {part.replace(/^https?:\/\/(www\.)?/i, "")}
      </a>
    ) : (
      part
    ),
  );
}
