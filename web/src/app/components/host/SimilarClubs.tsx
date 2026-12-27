import { similarTo } from "../../clubs/search";
import { useClubs } from "../../hooks/useClubs";
import type { OrgSummary } from "../../utils/types";
import Part from "../ui/Part";
import Row, { Rows } from "../ui/Row";
import { ClubLogo } from "./HostMark";

/** For someone who came to a club with nothing planned: where else to look. Nothing when no other is much like it. */
export default function SimilarClubs({ org }: { org: OrgSummary }) {
  const { clubs } = useClubs();
  const similar = similarTo(org.org_id, clubs ?? []);
  if (similar.length === 0) return null;
  return (
    <Part title="Similar clubs">
      <Rows>
        {similar.map(({ id, name, logo }) => (
          <Row
            key={id}
            isFlush
            to={{ kind: "club", id }}
            mark={<ClubLogo id={id} name={name} logo={logo} size={30} />}
            title={
              <span className="flex min-h-[30px] items-center">
                <span className="line-clamp-3">{name}</span>
              </span>
            }
          />
        ))}
      </Rows>
    </Part>
  );
}
