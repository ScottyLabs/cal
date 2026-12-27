import { useState } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useToast } from "~/context/ToastContext";
import { useResource } from "../../hooks/useResource";
import { statusOf } from "../../utils/api/api";
import { fetchGuests } from "../../utils/api/events";
import type { EventPage, GuestList as Guests } from "../../utils/types";
import { endOf } from "../../utils/session";
import { LoadError } from "../ui/States";
import { fileName, toCsv, toLines } from "./guests";
import { LINK } from "./Host";
import MessageGuests from "./MessageGuests";
import type { EventData } from "./useEvent";

/** Nothing for site admins, who can edit the event but do not see who comes. */
const load = async (key: string): Promise<Guests | undefined> => {
  const [id, day] = key.split("/");
  try {
    return await fetchGuests(Number(id), day);
  } catch (error) {
    if (statusOf(error) === 403) return undefined;
    throw error;
  }
};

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

const SHOWN = 6;

function Names({ guests }: Pick<Guests, "guests">) {
  const [isAll, setIsAll] = useState(false);
  const shown = isAll ? guests : guests.slice(0, SHOWN);
  return (
    <>
      <ul className="divide-y divide-line border-y border-line">
        {shown.map(({ name, email }) => (
          <li key={email} className="flex items-center justify-between gap-3">
            <span className="min-w-0 truncate font-semibold">{name}</span>
            <a
              href={`mailto:${email}`}
              className="min-w-0 truncate py-[7px] text-muted underline-offset-2 hover:text-ink hover:underline max-md:py-2.5"
            >
              {email}
            </a>
          </li>
        ))}
      </ul>
      {shown.length < guests.length && (
        <button
          type="button"
          className="tap mt-2 rounded font-medium underline-offset-[3px] hover:underline"
          onClick={() => setIsAll(true)}
        >
          Show {guests.length - shown.length} more
        </button>
      )}
    </>
  );
}

/** Who signed up for this date, for the people who hold it. */
export default function GuestList({
  event: { session },
  page: { spots, first_time: firstTime },
}: {
  event: EventData;
  page: EventPage;
}) {
  const toast = useToast();
  const { version } = useCalendar();
  const { data, error, retry } = useResource(load, `${session.event_id}/${session.day}`, version);
  if (error) {
    return (
      <section aria-label="Guest list" className="mt-7">
        <LoadError onRetry={retry}>Couldn't load the guest list.</LoadError>
      </section>
    );
  }
  if (!data) return null;

  const { guests, has_email: hasEmail } = data;
  const coming = guests.filter(({ waiting }) => !waiting);
  const inLine = guests.filter(({ waiting }) => waiting);
  const note = [
    ...(inLine.length > 0 ? [`${inLine.length} on the waitlist`] : []),
    ...(firstTime ? [`${firstTime} for the first time`] : []),
  ].join(", ");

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
    <section aria-label="Guest list" className="mt-7">
      <p className="leading-none">
        <span className="num text-40 leading-[34px] compressed">{coming.length}</span>{" "}
        <span className="ml-0.5 text-14 text-muted">
          {spots !== null && `of ${spots} `}signed up
        </span>
      </p>
      {spots !== null && <Marks taken={coming.length} spots={spots} waiting={inLine.length} />}
      {note && <p className="mt-1.5 text-muted">{note}</p>}
      {coming.length > 0 && (
        <div className="mt-3">
          <Names guests={coming} />
        </div>
      )}
      {inLine.length > 0 && (
        <>
          <h3 className="mb-2 mt-5 font-semibold">Waitlist</h3>
          <Names guests={inLine} />
        </>
      )}
      {guests.length > 0 && (
        <p className="mt-5 flex flex-wrap gap-x-4 gap-y-2">
          {endOf(session) > new Date() && (
            <MessageGuests session={session} guests={guests} hasEmail={hasEmail} />
          )}
          <button type="button" className={LINK} onClick={() => void copy()}>
            Copy list
          </button>
          <button
            type="button"
            className={LINK}
            onClick={() => download(fileName(session), toCsv(guests))}
          >
            Download list
          </button>
        </p>
      )}
    </section>
  );
}
