import { useCallback, useEffect, useState } from "react";
import Button from "@components/ui/Button";
import { useRecountRequests } from "@components/frame/Account";
import { LoadError } from "@components/ui/States";
import { useToast } from "~/context/ToastContext";
import { type Claim, decideClaim, getClaims, refusal } from "../utils/api/claims";
import { Rows } from "./parts";

/** The people who ask to run a course or club, or to add a club. Takes no space when there are none. */
export default function Requests({ onApproved }: { onApproved: () => void }) {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [failed, setFailed] = useState(false);
  const [deciding, setDeciding] = useState<number | null>(null);
  const toast = useToast();
  const recount = useRecountRequests();

  const load = useCallback(async () => {
    try {
      setClaims(await getClaims());
      setFailed(false);
    } catch (err) {
      console.error("Failed to load requests:", err);
      setFailed(true);
    }
  }, []);

  useEffect(() => void load(), [load]);

  const decide = async (claim: Claim, approve: boolean) => {
    setDeciding(claim.id);
    try {
      await decideClaim(claim.id, approve);
      if (approve) onApproved();
    } catch (err) {
      toast({ message: refusal(err, "That could not be saved. Try again.").error });
    }
    await load();
    recount();
    setDeciding(null);
  };

  if (claims.length === 0 && !failed) return null;
  return (
    <section className="mb-10 max-w-3xl">
      <h2 className="mb-2.5 text-[15px] font-semibold tracking-[-0.01em]">Requests</h2>
      {failed && (
        <LoadError onRetry={() => void load()}>The requests could not be loaded.</LoadError>
      )}
      <Rows>
        {claims.map((claim) => {
          const who = claim.name ?? claim.email;
          return (
            <li key={claim.id} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 py-3">
              <div className="min-w-0 flex-[1_1_12rem] break-words">
                <p className="font-semibold">
                  {claim.host}
                  {claim.org_id === null && (
                    <span className="font-normal text-muted"> (new club)</span>
                  )}
                </p>
                <p>{claim.note}</p>
                <p className="text-muted">
                  {claim.name && `${claim.name}, `}
                  {claim.email}
                </p>
              </div>
              <div className="flex gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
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
    </section>
  );
}
