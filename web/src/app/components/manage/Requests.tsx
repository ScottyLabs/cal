import { useCallback, useEffect, useState } from "react";
import { useToast } from "~/context/ToastContext";
import { type Claim, decideClaim, getClaims, refusal } from "../../utils/api/claims";
import { useAccountReload } from "../frame/Account";
import Part from "../host/Part";
import Button from "../ui/Button";
import { LoadError } from "../ui/States";
import Rows from "./Rows";

type Props = {
  /** Only those for this course or club. */
  hostId?: number;
  onDecided?: () => void;
};

/** The people who ask to run a course or club, or to add a club. Takes no space when there are none. */
export default function Requests({ hostId, onDecided }: Props) {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [failed, setFailed] = useState(false);
  const [deciding, setDeciding] = useState<number | null>(null);
  const toast = useToast();
  const reloadAccount = useAccountReload();

  const load = useCallback(async () => {
    try {
      const all = await getClaims();
      setClaims(all.filter(({ org_id }) => hostId === undefined || org_id === hostId));
      setFailed(false);
    } catch (err) {
      console.error("Failed to load requests:", err);
      setFailed(true);
    }
  }, [hostId]);

  useEffect(() => void load(), [load]);

  const decide = async (claim: Claim, approve: boolean) => {
    setDeciding(claim.id);
    try {
      await decideClaim(claim.id, approve);
    } catch (err) {
      toast({ message: refusal(err, "Couldn't save your answer. Try again.").error });
    }
    await load();
    reloadAccount();
    onDecided?.();
    setDeciding(null);
  };

  if (claims.length === 0 && !failed) return null;
  return (
    <Part title="Requests">
      {failed && <LoadError onRetry={() => void load()}>Couldn't load requests.</LoadError>}
      <Rows>
        {claims.map((claim) => {
          const who = claim.name ?? claim.email;
          return (
            <li key={claim.id} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 py-3">
              <div className="min-w-0 flex-[1_1_12rem] break-words">
                {hostId === undefined && (
                  <p className="font-semibold">
                    {claim.host}
                    {claim.org_id === null && (
                      <span className="font-normal text-muted"> (new club)</span>
                    )}
                  </p>
                )}
                <p>{claim.note}</p>
                <p className="text-muted">
                  {claim.name && `${claim.name}, `}
                  {claim.email}
                </p>
              </div>
              <div className="flex gap-2 max-md:w-full max-md:[&>*]:flex-1">
                <Button
                  size="sm"
                  variant="primary"
                  aria-label={`Approve ${who} for ${claim.host}`}
                  disabled={deciding !== null}
                  onClick={() => void decide(claim, true)}
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  aria-label={`Decline ${who} for ${claim.host}`}
                  disabled={deciding !== null}
                  onClick={() => void decide(claim, false)}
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
