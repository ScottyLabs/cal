import { Menu, MenuButton } from "@headlessui/react";
import { type ReactNode, useRef, useState } from "react";
import { useToast } from "~/context/ToastContext";
import { changed, propose } from "../../data/store";
import { AT_TIMES, useData } from "../../data/useData";
import { useNow } from "../../hooks/useNow";
import { fetchGuests, removeGuest, saveHere } from "../../utils/api/events";
import type { EventPage, Guest, GuestList as Guests } from "../../utils/types";
import { addDays } from "../../utils/days";
import { overAt } from "../../utils/session";
import FormModal from "../FormModal";
import { SearchInput } from "../ui/Field";
import { quietLink } from "../ui/links";
import { MenuItem, MenuItems } from "../ui/Menu";
import { Empty, LoadError, Skeleton } from "../ui/States";
import { countGuests, isDoorOpen } from "./checkIn";
import { countAnswers, fileName, toCsv, toLines } from "./guests";
import Part from "../ui/Part";
import GuestNames, { Said } from "./GuestNames";
import MessageGuests from "./MessageGuests";
import type { EventData } from "./useEvent";

/** With the mark at the beginning that Excel needs to read accents right. */
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** More would be too thin to tell apart. */
const MOST_MARKS = 60;

/** One mark for each spot: filled when it is taken, and an outlined one for everyone who waits. */
function Marks({ taken, spots, waiting }: { taken: number; spots: number; waiting: number }) {
  const parts = [
    { name: "taken", count: taken, look: "bg-ink" },
    { name: "free", count: spots - taken, look: "bg-fill-strong" },
    { name: "waiting", count: waiting, look: "shadow-[inset_0_0_0_1px_rgb(var(--ink)/0.3)]" },
  ].filter(({ count }) => count > 0);
  const isDrawnOut = spots + waiting <= MOST_MARKS;
  return (
    <div aria-hidden className="mt-2.5 flex h-[18px] gap-[2px]">
      {parts.flatMap(({ name, count, look }) =>
        isDrawnOut ? (
          Array.from({ length: count }, (_, i) => (
            <span key={`${name}/${i}`} data-mark={name} className={`flex-1 ${look}`} />
          ))
        ) : (
          <span
            key={name}
            data-mark={name}
            className={`min-w-[3px] basis-0 ${look}`}
            style={{ flexGrow: count }}
          />
        ),
      )}
    </div>
  );
}

/** In days, as in the API: how long its hosts can write to those who were there. */
const WRITTEN_TO = 14;
/** From so many guests on there is a search. */
const MANY = 20;
/** While others can check people in too. */
const ARRIVING = { ...AT_TIMES, every: 8000 };

/** Who signed up for this date, for the people who hold it. */
export default function GuestList({
  event: { session },
  page: { spots, first_time: firstTime },
  children,
}: {
  event: EventData;
  page: EventPage;
  /** What comes after it, which waits until it is known how long it is. */
  children: ReactNode;
}) {
  const toast = useToast();
  const { event_id: id, day } = session;
  const key = `guests/${id}/${day}`;
  const now = useNow();
  const isOpen = isDoorOpen(session, now);
  const often = isOpen ? ARRIVING : AT_TIMES;
  const { data, error, retry } = useData(key, () => fetchGuests(id, day), often);
  const [term, setTerm] = useState("");
  const saving = useRef(new Set<number>());
  const [removing, setRemoving] = useState<Guest>();
  if (error) {
    return (
      <>
        <section aria-label="Guest list" className="mt-7">
          <LoadError onRetry={retry}>Couldn't load the guest list.</LoadError>
        </section>
        {children}
      </>
    );
  }
  if (!data) return <Skeleton className="mt-7 h-[34px] w-44" />;

  const { questions, has_email: hasEmail } = data;
  const guests = data.guests ?? [];
  const { signed_up: signedUp, waiting, here, of } = data.counts ?? countGuests(guests);
  const coming = guests.filter(({ waiting }) => !waiting);
  const inLine = guests.filter(({ waiting }) => waiting);
  const counts = questions.map((question, i) =>
    countAnswers(
      question,
      coming.map(({ answers }) => answers[i] ?? null),
    ),
  );
  const isOver = overAt(session) < now;
  // First who signed up, then who is here, and in the end who came.
  const isAfter = isOver && here > 0;
  const isArriving = isOpen && !isOver && of > 0;
  const left = spots === null ? 0 : spots - signedUp;
  // Of the first event of a club it says nothing.
  const areNew = !!firstTime && firstTime < signedUp && firstTime;
  let count = [
    `${spots === null ? "" : `of ${spots} `}signed up`,
    waiting > 0 && `${waiting} on the waitlist`,
    areNew && `${areNew} for the first time`,
  ];
  if (isArriving) {
    count = [
      `of ${of} here`,
      left > 0 && `${left} spot${left === 1 ? "" : "s"} left`,
      waiting > 0 && `${waiting} on the waitlist`,
    ];
  }
  if (isAfter) count = [`of ${of} came`, areNew && `${areNew} signed up for the first time`];
  const marks = isArriving || isAfter ? { taken: here, spots: of } : { taken: signedUp, spots };

  const wanted = term.trim().toLowerCase();
  const find = (list: Guest[]) =>
    list.filter(({ name, email }) => `${name} ${email}`.toLowerCase().includes(wanted));
  const [shownComing, shownInLine] = [find(coming), find(inLine)];
  const check = async (guest: Guest) => {
    // A second tap on someone who is just being checked in would check them out.
    if (saving.current.has(guest.id)) return;
    saving.current.add(guest.id);
    const at = guest.here ? null : new Date().toISOString();
    try {
      await propose<Guests>(
        key,
        (list) => ({
          ...list,
          guests: list.guests!.map((one) => (one.id === guest.id ? { ...one, here: at } : one)),
        }),
        () => saveHere(id, day, guest.id, !!at),
        ["door/"],
      );
    } catch (error) {
      console.error("Failed to check in a guest", error);
      toast({ message: `Couldn't save your change for ${guest.name}. Try again.` });
    }
    saving.current.delete(guest.id);
  };
  const names = {
    questions,
    isFound: !!wanted,
    onCheck: isOpen ? (guest: Guest) => void check(guest) : undefined,
    onRemove: isOpen || isOver ? undefined : setRemoving,
  };

  const copy = async (text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ message });
    } catch (error) {
      console.error("Failed to copy the guest list", error);
      toast({ message: "Couldn't copy the list. Download it instead." });
    }
  };

  return (
    <>
      <section aria-label="Guest list" className="mt-7">
        <p className="flex items-baseline gap-2">
          <span className="num text-40 leading-[34px] compressed">
            {isAfter || isArriving ? here : signedUp}
          </span>
          <span className="min-w-0 text-14 leading-[18px]">{count.filter(Boolean).join(", ")}</span>
        </p>
        {marks.spots !== null && (
          <Marks {...marks} spots={marks.spots} waiting={isAfter ? 0 : waiting} />
        )}
        {!data.guests && (
          <p className="mt-3 text-muted">Names are shown for a year after an event.</p>
        )}
        {guests.length > 0 && (
          <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2">
            {now < addDays(overAt(session), WRITTEN_TO) && (
              <MessageGuests
                session={session}
                // Once it is over, those who came, if anyone was checked in.
                guests={isAfter ? guests.filter((guest) => guest.here) : isOver ? coming : guests}
                hasEmail={hasEmail}
              />
            )}
            <Menu>
              <MenuButton className={quietLink}>Copy or download</MenuButton>
              <MenuItems>
                {coming.length > 0 && (
                  <MenuItem
                    onClick={() =>
                      void copy(
                        coming.map(({ email }) => email).join(", "),
                        `Copied ${coming.length} email${coming.length === 1 ? "" : "s"}`,
                      )
                    }
                  >
                    Copy emails
                  </MenuItem>
                )}
                <MenuItem
                  onClick={() => void copy(toLines(guests, questions), "Guest list copied")}
                >
                  Copy list
                </MenuItem>
                <MenuItem onClick={() => download(fileName(session), toCsv(guests, questions))}>
                  Download list
                </MenuItem>
              </MenuItems>
            </Menu>
          </div>
        )}
        <div className="mt-3 empty:hidden">
          <Said questions={questions} answers={counts} withQuestions />
        </div>
        {guests.length >= MANY && (
          <SearchInput
            label="Search guests"
            placeholder="Search guests"
            className="mt-3"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        )}
        {shownComing.length > 0 && (
          <div className="mt-3">
            <GuestNames guests={shownComing} {...names} />
          </div>
        )}
        {shownInLine.length > 0 && (
          <Part title="Waitlist">
            <GuestNames guests={shownInLine} {...names} />
          </Part>
        )}
        {wanted && shownComing.length + shownInLine.length === 0 && (
          <Empty>{`No guests match "${term.trim()}"`}</Empty>
        )}
      </section>
      {removing && (
        <FormModal
          title={`Remove ${removing.name}?`}
          submit="Remove"
          danger
          onFail={() => `Couldn't remove ${removing.name}. Try again.`}
          onClose={() => setRemoving(undefined)}
          onSubmit={async () => {
            await removeGuest(id, day, removing.id);
            await changed(key, "event/");
          }}
        >
          <p>
            {`They'll see this in CMU Cal${hasEmail ? " or by email" : ""}, and can sign up again.`}
            {!removing.waiting && waiting > 0 && " The next person on the waitlist gets the spot."}
          </p>
        </FormModal>
      )}
      {children}
    </>
  );
}
