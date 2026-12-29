import { useState } from "react";
import { useToast } from "~/context/ToastContext";
import { changed } from "../../data/store";
import { AT_TIMES, useData } from "../../data/useData";
import { ApiError } from "../../utils/api/api";
import { fetchGuests, letIn, saveHere } from "../../utils/api/events";
import { formatStart } from "../../utils/calendarUtils";
import { onCampus } from "../../utils/clock";
import type { Session } from "../../utils/session";
import Modal from "../Modal";
import { SearchInput } from "../ui/Field";
import { LoadError } from "../ui/States";

const ROW =
  "flex min-h-11 w-full items-center gap-3 rounded-control px-2 py-1 text-left hover:bg-fill disabled:hover:bg-transparent";
/** Guests can read this screen, so there are no names before so many letters, and never many. */
const [LETTERS, SHOWN] = [2, 5];

/** Anyone can read the screen. */
const firstOf = (name: string) => name.split(" ")[0]!;

type Props = { session: Session; onClose: () => void };

/** At the door, for who cannot scan the code: a guest by name, or anyone by Andrew ID. It closes once they are checked in, and the screen greets them. */
export default function FindGuest({ session: { event_id: id, day }, onClose }: Props) {
  const { data, error, retry } = useData(
    `guests/${id}/${day}`,
    () => fetchGuests(id, day),
    AT_TIMES,
  );
  const toast = useToast();
  const [term, setTerm] = useState("");
  const [problem, setProblem] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);
  const wanted = term.trim().toLowerCase();
  const isLong = wanted.length >= LETTERS;
  const found = isLong
    ? (data?.guests ?? []).filter(({ name, email }) =>
        `${name} ${email}`.toLowerCase().includes(wanted),
      )
    : [];
  const andrewId = wanted.replace(/@andrew\.cmu\.edu$/, "");
  const isNew =
    /^[a-z][a-z0-9]{2,7}$/.test(andrewId) &&
    !found.some(({ email }) => email.split("@")[0] === andrewId);

  /** `checkIn` gives who that was. The wrong one is taken back with one tap. */
  const save = async (checkIn: () => Promise<{ id: number; said: string }>) => {
    setIsBusy(true);
    try {
      const { id: guestId, said } = await checkIn();
      const undo = async () => {
        try {
          await saveHere(id, day, guestId, false);
          toast({ message: "Check-in undone" });
        } catch (error) {
          console.error("Failed to take back a check-in", error);
          toast({ message: "Couldn't undo it. Tap the time beside their name on the guest list." });
        }
        void changed("door/", "guests/");
      };
      toast({ message: said, action: { label: "Undo", onClick: () => void undo() } });
      void changed("door/", "guests/");
      onClose();
    } catch (error) {
      console.error("Failed to check in a guest", error);
      const isClosed = error instanceof ApiError && error.status === 409;
      setProblem(isClosed ? "Check-in is closed." : "Couldn't check them in. Try again.");
      setIsBusy(false);
    }
  };

  return (
    <Modal show title="Find a guest" onClose={onClose}>
      <SearchInput
        label="Name or Andrew ID"
        placeholder="Name or Andrew ID"
        autoFocus
        autoComplete="off"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
      />
      {/* As high from the beginning, so that nothing moves under a finger. */}
      <div className="mt-2 min-h-[156px]">
        {error && <LoadError onRetry={retry}>Couldn't load the guest list.</LoadError>}
        {found.slice(0, SHOWN).map(({ id: guestId, name, waiting, here }) => (
          <button
            key={guestId}
            type="button"
            className={ROW}
            disabled={isBusy || !!here}
            onClick={() =>
              void save(async () => {
                await saveHere(id, day, guestId, true);
                return { id: guestId, said: `Checked in ${firstOf(name)}` };
              })
            }
          >
            <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
            <span className="flex-shrink-0 text-muted">
              {here
                ? `Here since ${formatStart(onCampus(here))}`
                : waiting
                  ? "On the waitlist"
                  : ""}
            </span>
          </button>
        ))}
        {data && isLong && isNew && (
          <button
            type="button"
            className={ROW}
            disabled={isBusy}
            onClick={() =>
              void save(async () => {
                const who = await letIn(id, day, andrewId);
                const hint = who.has_account
                  ? ""
                  : ". They're new to CMU Cal, so check the spelling.";
                return { id: who.id, said: `Checked in ${who.name}${hint}` };
              })
            }
          >
            <span className="min-w-0 flex-1 truncate font-semibold">Check in {andrewId}</span>
            <span className="flex-shrink-0 text-muted">Didn't sign up</span>
          </button>
        )}
        {data && isLong && !isNew && found.length === 0 && (
          <p className="px-2 pt-2 text-muted">No guest has this name. Try their Andrew ID.</p>
        )}
        {problem && (
          <p role="alert" className="px-2 pt-2 text-now">
            {problem}
          </p>
        )}
      </div>
    </Modal>
  );
}
