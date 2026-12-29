import Linked from "../ui/Linked";

/** What someone wrote about an event or its host. */
export default function About({ text, isPage }: { text: string; isPage: boolean }) {
  return (
    <p
      dir="auto"
      className={`whitespace-pre-line break-words text-muted [text-wrap:pretty] ${isPage ? "text-15 leading-[23px]" : "text-14 leading-5"}`}
    >
      <Linked text={text} />
    </p>
  );
}
