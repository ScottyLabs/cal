import type { ReactNode } from "react";
import { useData } from "../../data/useData";
import { decideClaim, getClaims } from "../../utils/api/claims";
import { acceptHosting, getHostRequests, removeHost } from "../../utils/api/events";
import { formatDay, formatMonthDay } from "../../utils/calendarUtils";
import { onCampus } from "../../utils/clock";
import { fromKey } from "../../utils/days";
import { type Open, openHost } from "../../utils/open";
import Part from "../ui/Part";
import Row, { Rows } from "../ui/Row";
import { LoadError } from "../ui/States";
import YesOrNo from "../YesOrNo";

type Request = {
  key: string;
  title: ReactNode;
  to?: Open;
  lines: [string, string];
  /** Whom or what the buttons are about, for screen readers. */
  about: string;
  yes: "Approve" | "Accept";
  answer: (isYes: boolean) => Promise<unknown>;
};

const load = () => Promise.all([getClaims(), getHostRequests()]);

/** Those for one course or club, or without its id everything that a site admin decides. */
function requestsOf([claims, hosting]: Awaited<ReturnType<typeof load>>, hostId?: number) {
  const isHere = (id: number | null) => !hostId || id === hostId;
  return [
    ...claims
      .filter(({ org_id }) => isHere(org_id))
      .map(({ id, org_id, host, name, email, note, sent }): Request => {
        const who = name ?? email;
        return {
          key: `claim/${id}`,
          title: hostId ? (
            who
          ) : (
            <>
              {host}
              {org_id === null && <span className="font-normal text-muted"> (new club)</span>}
            </>
          ),
          // Whoever decides looks at the club first, and from there at its source.
          to: hostId || org_id === null ? undefined : openHost({ id: org_id, name: host }),
          lines: [
            `${note}, ${formatMonthDay(onCampus(sent))}`,
            !hostId && name ? `${name}, ${email}` : email,
          ],
          about: `${who} for ${host}`,
          yes: "Approve",
          answer: (isYes) => decideClaim(id, isYes),
        };
      }),
    ...hosting
      // A person answers on the page of the event.
      .filter(({ org_id, is_you }) => !is_you && isHere(org_id))
      .map(({ event_id: id, key, day, title, host, asked }): Request => ({
        key: `host/${id}`,
        title,
        to: { kind: "event", id, day, key },
        lines: [formatDay(fromKey(day)), `${host} invited ${asked} to co-host`],
        about: `${asked} co-hosting ${title}`,
        yes: "Accept",
        answer: (isYes) => (isYes ? acceptHosting(id) : removeHost(id)),
      })),
  ];
}

type Props = {
  /** Only those for this course or club. */
  hostId?: number;
  /** What comes after them, which waits until it is known whether there are any. */
  children?: ReactNode;
};

/** Who asks to run a course or club, to add a club, or to hold an event together. Takes no space when nobody does. */
export default function Requests({ hostId, children }: Props) {
  const { data, error, retry } = useData("requests/all", load);
  const requests = data && requestsOf(data, hostId);

  if (!requests && !error) return null;
  return (
    <>
      {requests?.length !== 0 && (
        <Part title="Requests">
          {error && <LoadError onRetry={retry}>Couldn't load requests.</LoadError>}
          <Rows>
            {requests?.map(({ key, title, to, lines, about, yes, answer }) => (
              <Row
                key={key}
                isFlush
                title={title}
                to={to}
                below={<YesOrNo yes={yes} about={about} onAnswer={answer} />}
              >
                {lines.map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
              </Row>
            ))}
          </Rows>
        </Part>
      )}
      {children}
    </>
  );
}
