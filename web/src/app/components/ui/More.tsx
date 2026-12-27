import { quietLink } from "./links";

type Props = { count: number; onClick: () => void };

/** Shows the rest of a list. */
export default function More({ count, onClick }: Props) {
  if (count <= 0) return null;
  return (
    <button type="button" className={`${quietLink} mt-2.5`} onClick={onClick}>
      {count} more
    </button>
  );
}
