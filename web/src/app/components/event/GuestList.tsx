import { useToast } from "~/context/ToastContext";
import { useResource } from "../../hooks/useResource";
import { statusOf } from "../../utils/api/api";
import { fetchGuests } from "../../utils/api/events";
import type { GuestList as Guests } from "../../utils/types";
import Part from "../host/Part";
import Button from "../ui/Button";
import { LoadError } from "../ui/States";
import { fileName, toCsv, toLines } from "./guests";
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

/** Who signed up for this date, for the people who hold it. */
export default function GuestList({ event: { session, page, isHosting } }: { event: EventData }) {
  const toast = useToast();
  const { data, error, retry } = useResource(load, `${session.event_id}/${session.day}`);
  if (error) {
    return (
      <Part title="Guest list">
        <LoadError onRetry={retry}>Couldn't load the guest list.</LoadError>
      </Part>
    );
  }
  if (!data) return null;

  const { guests } = data;
  const firstTime = page?.first_time;
  const note = [
    ...(guests.length > 0 ? [`${guests.length} signed up`] : []),
    ...(firstTime ? [`${firstTime} first-timer${firstTime === 1 ? "" : "s"}`] : []),
  ].join(", ");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toLines(guests));
      toast({ message: "Guest list copied" });
    } catch (error) {
      console.error("Failed to copy the guest list", error);
      toast({ message: "Couldn't copy the list. Try downloading it." });
    }
  };

  return (
    <Part title="Guest list" note={note}>
      <ul className="border-t border-line">
        {isHosting && (
          <li className="flex h-[38px] items-center justify-between border-b border-line">
            <b className="font-semibold">You</b>
            <span className="text-faint">Host</span>
          </li>
        )}
        {guests.map(({ name, email }) => (
          <li key={email} className="flex h-[38px] items-center gap-3 border-b border-line">
            <span className="min-w-0 flex-1 truncate">{name}</span>
            <a
              href={`mailto:${email}`}
              className="min-w-0 truncate text-faint underline-offset-2 hover:text-ink hover:underline"
            >
              {email}
            </a>
          </li>
        ))}
        {!isHosting && guests.length === 0 && (
          <li className="flex h-[38px] items-center border-b border-line text-muted">
            No sign-ups yet
          </li>
        )}
      </ul>
      <p className="mt-[9px] text-faint">
        {isHosting
          ? "Only you can see this list."
          : `Only people who manage ${session.host} can see this list.`}
      </p>
      {guests.length > 0 && (
        <div className="mt-3 flex gap-2">
          <Button variant="outline" size="sm" onClick={() => void copy()}>
            Copy
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => download(fileName(session), toCsv(guests))}
          >
            Download
          </Button>
        </div>
      )}
    </Part>
  );
}
