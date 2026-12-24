import Button from "../ui/Button";

type Props = { count: number; onClick: () => void };

/** Shows the rest of a list. */
export default function More({ count, onClick }: Props) {
  if (count <= 0) return null;
  return (
    <Button variant="faint" size="sm" className="-ml-3 mt-1" onClick={onClick}>
      {count} more
    </Button>
  );
}
