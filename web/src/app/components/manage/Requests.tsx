import { type ReactNode, useCallback, useEffect, useState } from "react";
import { useToast } from "~/context/ToastContext";
import { decideClaim, getClaims, refusal } from "../../utils/api/claims";
import { acceptHosting, getHostRequests, removeHost } from "../../utils/api/events";
import { formatDay } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";
import { useAccountReload } from "../frame/Account";
import Part from "../host/Part";
import OpenLink from "../OpenLink";
import Button from "../ui/Button";
import { LoadError } from "../ui/States";
import Rows from "./Rows";

/** Something that waits for a yes or a no. */
type Request = {
  key: string;
  title: ReactNode;
  lines: [string, string];
  /** Whom or what the buttons are about, for screen readers. */
  about: string;
  yes: "Approve" | "Accept";
  answer: (isYes: boolean) => Promise<unknown>;
};

/** Those for one course or club, or without it everything that a site admin decides. */
async function loadRequests(hostId?: number): Promise<Request[]> {
  const [claims, hosting] = await Promise.all([getClaims(), getHostRequests()]);
  const isHere = (id: number | null) => hostId === undefined || id === hostId;
  return [
    ...claims
      .filter(({ org_id }) => isHere(org_id))
      .map(({ id, org_id, host, name, email, note }): Request => {
        const who = name ?? email;
        return {
          key: `claim/${id}`,
          title:
            hostId === undefined ? (
              <>
                {host}
                {org_id === null && (
                  <span className="font-normal text-muted"> (new club)</span>
                )}
              </>
            ) : (
              who
            ),
          lines: [note, hostId === undefined && name ? `${name}, ${email}` : email],
          about: `${who} for ${host}`,
          yes: "Approve",
          answer: (isYes) => decideClaim(id, isYes),
        };
      }),
    ...hosting
      // A person answers on the page of the event.
      .filter(({ org_id, is_you }) => !is_you && isHere(org_id))
      .map(({ event_id: id, day, title, host }): Request => ({
        key: `host/${id}`,
        title: (
          <OpenLink
            to={{ kind: "event", id, day }}
            className="underline-offset-[3px] hover:underline"
          >
            {title}
          </OpenLink>
        ),
        lines: [formatDay(fromKey(day)), `${host} asked to host this event together`],
        about: `hosting ${title}`,
        yes: "Accept",
        answer: (isYes) => (isYes ? acceptHosting(id) : removeHost(id)),
      })),
  ];
}

type Props = {
  /** Only those for this course or club. */
  hostId?: number;
  onDecided?: () => void;
};

/** Who asks to run a course or club, to add a club, or to hold an event together. Takes no space when nobody does. */
export default function Requests({ hostId, onDecided }: Props) {
  const [requests, setRequests] = useState<Request[]>([]);
  const [failed, setFailed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const toast = useToast();
  const reloadAccount = useAccountReload();

  const load = useCallback(async () => {
    try {
      setRequests(await loadRequests(hostId));
      setFailed(false);
    } catch (err) {
      console.error("Failed to load requests:", err);
      setFailed(true);
    }
  }, [hostId]);

  useEffect(() => void load(), [load]);

  const decide = async ({ answer }: Request, isYes: boolean) => {
    setIsBusy(true);
    try {
      await answer(isYes);
    } catch (err) {
      toast({ message: refusal(err, "Couldn't save your answer. Try again.").error });
    }
    await load();
    reloadAccount();
    onDecided?.();
    setIsBusy(false);
  };

  if (requests.length === 0 && !failed) return null;
  return (
    <Part title="Requests">
      {failed && <LoadError onRetry={() => void load()}>Couldn't load requests.</LoadError>}
      <Rows>
        {requests.map((request) => {
          const { key, title, lines, about, yes } = request;
          return (
            <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 py-3">
              <div className="min-w-0 flex-[1_1_12rem] break-words">
                <p className="font-semibold">{title}</p>
                <p>{lines[0]}</p>
                <p className="text-muted">{lines[1]}</p>
              </div>
              <div className="flex gap-2 max-md:w-full max-md:[&>*]:flex-1">
                <Button
                  size="sm"
                  variant="primary"
                  aria-label={`${yes} ${about}`}
                  disabled={isBusy}
                  onClick={() => void decide(request, true)}
                >
                  {yes}
                </Button>
                <Button
                  size="sm"
                  aria-label={`Decline ${about}`}
                  disabled={isBusy}
                  onClick={() => void decide(request, false)}
                >
                  Decline
                </Button>
              </div>
            </li>
          );
        })}
      </Rows>
    </Part>
  );
}
