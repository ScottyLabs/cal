import { shortName } from "../../utils/api/organizations";
import { ClubLogo } from "../host/HostMark";

type Props = { id: number; name: string; logo?: string | null };

/** Whose poster it is, in its corner: the logo of a club or the number of a course. */
export default function PosterMark({ id, name, logo }: Props) {
  const number = shortName(name);
  return number === name ? (
    <ClubLogo id={id} name={name} logo={logo} size={40} />
  ) : (
    <span className="num">{number}</span>
  );
}
