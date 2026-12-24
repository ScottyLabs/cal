import { shortName } from "../utils/api/organizations";

/** The name of a course or club, with what people call it emphasised: "15-122" of a course. */
export default function OrgName({ name }: { name: string }) {
  const short = shortName(name);
  return (
    <>
      <span className="font-medium">{short}</span>
      {name.slice(short.length)}
    </>
  );
}
