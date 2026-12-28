import { type ReactNode, useState } from "react";
import Link from "next/link";
import { Menu, MenuButton } from "@headlessui/react";
import { useToast } from "~/context/ToastContext";
import { change, changed } from "../../data/store";
import { STEADY, useData } from "../../data/useData";
import { useOften } from "../../data/useOften";
import { useNow } from "../../hooks/useNow";
import { fetchGuests, saveHere } from "../../utils/api/events";
import { formatStart } from "../../utils/calendarUtils";
import { onCampus } from "../../utils/clock";
import { doorPath } from "../../utils/open";
import type { EventPage, Guest, GuestList as Guests, Question } from "../../utils/types";
import { endOf } from "../../utils/session";
import { SearchInput } from "../ui/Field";
import { MenuItem, MenuItems } from "../ui/Menu";
import { Empty, LoadError, Skeleton } from "../ui/States";
import { cameOf, isDoorOpen } from "./checkIn";
import { countChoices, fileName, toCsv, toLines } from "./guests";
import { quietLink } from "../ui/links";
import { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import More from "../ui/More";
import Part from "../ui/Part";
import { Rows } from "../ui/Row";
import MessageGuests from "./MessageGuests";
import type { EventData } from "./useEvent";

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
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

/** What was said to each question. With several, each says which one it is about. */
function Said({ questions, answers }: { questions: Question[]; answers: (string | null)[] }) {
  return questions.map(
    ({ id, text }, i) =>
      answers[i] && (
        <p key={id} className="break-words text-muted">
          {questions.length > 1 && <span className="text-faint">{text} </span>}
          {answers[i]}
        </p>
      ),
  );
}

/** At the end of a row: that they are here, since when, and the way back. Once check-in is over, only who came. */
function Here({ guest: { name, here }, onCheck }: { guest: Guest; onCheck?: () => void }) {
  const look = `${quietLink} col-start-2 row-start-1 gap-1`;
  const time = here && formatStart(onCampus(here));
  const mark = time ? (
    <>
      <Icon name="check" size={14} />
      {time}
    </>
  ) : (
    "Check in"
  );
  if (!onCheck) {
    return (
      time && (
        <span className={`${look} pointer-events-none`}>
          <span className="sr-only">Checked in at</span>
          {mark}
        </span>
      )
    );
  }
  return (
    <button
      type="button"
      aria-pressed={!!here}
      aria-label={time ? `${name}, checked in at ${time}` : `Check in ${name}`}
      className={`${look} ${here ? "!text-ink" : ""}`}
      onClick={onCheck}
    >
      {mark}
    </button>
  );
}

const SHOWN = 4;

type NamesProps = Pick<Guests, "guests" | "questions"> & {
  /** All of them, as of a search. */
  isFound: boolean;
  /** With who is here. */
  withHere: boolean;
  /** While people can be checked in. */
  onCheck?: (guest: Guest) => void;
};

function Names({ guests, questions, isFound, withHere, onCheck }: NamesProps) {
  const [isAllShown, setIsAll] = useState(false);
  const isAll = isAllShown || isFound;
  const shown = isAll ? guests : guests.slice(0, SHOWN);
  return (
    <>
      <Rows>
        {shown.map((guest) => (
          <li key={guest.id} className="[&>p:last-child]:pb-2">
            <div
              className={
                withHere
                  ? "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 pb-1 pt-[7px] last:pb-[7px] max-md:pt-2.5 max-md:last:pb-2.5"
                  : "flex items-center justify-between gap-3"
              }
            >
              <span className="min-w-0 truncate font-semibold">{guest.name}</span>
              <a
                href={`mailto:${guest.email}`}
                className={`${quietLink} !block min-w-0 truncate ${withHere ? "" : "py-[7px] max-md:py-2.5"}`}
              >
                {guest.email}
              </a>
              {withHere && <Here guest={guest} onCheck={onCheck && (() => onCheck(guest))} />}
            </div>
            <Said questions={questions} answers={guest.answers} />
          </li>
        ))}
      </Rows>
      <More count={guests.length - shown.length} onClick={() => setIsAll(true)} />
    </>
  );
}

/** From so many guests on there is a search. */
const MANY = 20;
/** In milliseconds, while others can check people in too. */
const PAUSE = 8000;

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
  const { data, error, retry } = useData(key, () => fetchGuests(id, day), STEADY);
  const now = useNow();
  const isOpen = isDoorOpen(session, now);
  useOften(isOpen ? key : "", PAUSE);
  const [term, setTerm] = useState("");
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

  const { guests, questions, has_email: hasEmail } = data;
  const coming = guests.filter(({ waiting }) => !waiting);
  const inLine = guests.filter(({ waiting }) => waiting);
  const counts = questions.map(
    (question, i) =>
      question.choices &&
      countChoices(
        question,
        coming.map(({ answers }) => answers[i] ?? null),
      ),
  );
  const { here, of } = cameOf(guests);
  const isOver = endOf(session) < now;
  const isAfter = isOver && here > 0;
  const count = isAfter
    ? [`of ${of} came`, ...(firstTime ? [`${firstTime} signed up for the first time`] : [])]
    : [
        `${spots === null ? "" : `of ${spots} `}signed up`,
        ...(here > 0 ? [`${here} here`] : []),
        ...(inLine.length > 0 ? [`${inLine.length} on the waitlist`] : []),
        ...(firstTime ? [`${firstTime} for the first time`] : []),
      ];

  const wanted = term.trim().toLowerCase();
  const find = (list: Guest[]) =>
    list.filter(({ name, email }) => `${name} ${email}`.toLowerCase().includes(wanted));
  const [shownComing, shownInLine] = [find(coming), find(inLine)];
  const check = async (guest: Guest) => {
    const at = guest.here ? null : new Date().toISOString();
    change<Guests>(key, (list) => ({
      ...list,
      guests: list.guests.map((one) => (one.id === guest.id ? { ...one, here: at } : one)),
    }));
    try {
      await saveHere(id, day, guest.id, !!at);
    } catch (error) {
      console.error("Failed to check in a guest", error);
      toast({ message: `Couldn't save your change for ${guest.name}. Try again.` });
    }
    void changed("guests/", "door/");
  };
  const names = {
    questions,
    isFound: !!wanted,
    withHere: isOpen || here > 0,
    onCheck: isOpen ? (guest: Guest) => void check(guest) : undefined,
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toLines(guests));
      toast({ message: "Guest list copied" });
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
            {isAfter ? here : coming.length}
          </span>
          <span className="min-w-0 text-14 leading-[18px]">{count.join(", ")}</span>
        </p>
        {spots !== null && !isAfter && (
          <Marks taken={coming.length} spots={spots} waiting={inLine.length} />
        )}
        {(guests.length > 0 || isOpen) && (
          <div className="mt-3.5 flex items-center gap-2">
            {!isOver && <MessageGuests session={session} guests={guests} hasEmail={hasEmail} />}
            {isOpen && (
              <Link
                href={doorPath({ id, key: session.key }, day)}
                className={buttonClass({ variant: "outline" })}
              >
                Check-in
              </Link>
            )}
            {guests.length > 0 && (
              <Menu>
                <MenuButton
                  aria-label="Guest list options"
                  className={`${buttonClass({ variant: "faint", size: "icon" })} -mr-2 ml-auto`}
                >
                  <Icon name="more" />
                </MenuButton>
                <MenuItems>
                  <MenuItem onClick={() => void copy()}>Copy list</MenuItem>
                  <MenuItem onClick={() => download(fileName(session), toCsv(guests, questions))}>
                    Download list
                  </MenuItem>
                </MenuItems>
              </Menu>
            )}
          </div>
        )}
        <div className="mt-3 empty:hidden">
          <Said questions={questions} answers={counts} />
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
            <Names guests={shownComing} {...names} />
          </div>
        )}
        {shownInLine.length > 0 && (
          <Part title="Waitlist">
            <Names guests={shownInLine} {...names} />
          </Part>
        )}
        {wanted && shownComing.length + shownInLine.length === 0 && (
          <Empty>{`No guests match "${term.trim()}"`}</Empty>
        )}
      </section>
      {children}
    </>
  );
}
