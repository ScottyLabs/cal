"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { useCalendar } from "~/context/CalendarContext";
import { useDraft } from "~/context/DraftContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useToast } from "~/context/ToastContext";
import type { EventType } from "../../types/EventType";
import { ApiError } from "../../utils/api/api";
import { createEvent, deleteEvent, savePicture, updateEvent } from "../../utils/api/events";
import { fromKey } from "../../utils/days";
import { sourceOf } from "../../utils/event";
import { check, type Draft, isTimed, posterOf, toCreate, toUpdate } from "../../utils/draft";
import { pathOf } from "../../utils/open";
import { anotherPoster } from "../../utils/poster";
import FormModal from "../FormModal";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import { MAIN } from "./Answer";
import DraftFollowers from "./DraftFollowers";
import DraftHosts, { CategoryChoice, HostName } from "./DraftHosts";
import DraftOptions from "./DraftOptions";
import DraftWhen from "./DraftWhen";
import { LINK } from "./Host";
import Poster from "./Poster";
import PosterMark from "./PosterMark";
import UploadPoster from "./UploadPoster";

const EXISTS = "This event already exists, with the same name, time and location.";

/** The API says no to these for a reason that the person can do something about. */
const REASONS: Record<number, string> = {
  409: "People are already going, so a guest list can't be added now. Turn it off to save.",
  429: "You've reached the limit of 10 events a day. Try again tomorrow.",
};

/** Where CMU takes requests for classrooms and for rooms in Cohon, Tepper, Heinz and Mellon Institute, from anyone with an Andrew ID. */
const BOOK_A_ROOM = "https://25live.collegenet.com/pro/cmu#!/home/event/form";

type Host = { id: number; name: string };

/** A person who hosts has no mark. */
function hostOf(draft: Draft, event?: EventType): Host | undefined {
  if (draft.category) {
    return { id: Number(draft.category.org_id), name: draft.category.organization_name };
  }
  if (event?.org && event.org_type !== "PERSON") {
    return { id: Number(event.org_id), name: event.org };
  }
}

function DeleteEvent({ event }: { event: EventType }) {
  const [isAsking, setIsAsking] = useState(false);
  const { done } = useDraft();
  const { refresh } = useCalendar();
  const router = useRouter();
  return (
    <p className="mt-4">
      <button type="button" className={`${LINK} max-md:h-9`} onClick={() => setIsAsking(true)}>
        Delete event
      </button>
      {isAsking && (
        <FormModal
          title={`Delete ${event.title}?`}
          submit="Delete"
          danger
          onFail={() => "Couldn't delete the event. Try again."}
          onClose={() => setIsAsking(false)}
          onSubmit={async () => {
            await deleteEvent(event.id);
            done();
            refresh();
            router.replace("/");
          }}
        >
          <p>
            {event.recurrence_rule && "This deletes every date, including past ones. "}
            It will be removed from everyone's calendar. This can't be undone.
          </p>
          {sourceOf(event) && (
            <p>{`This event comes from ${sourceOf(event)}. Delete it there too, or it will come back.`}</p>
          )}
        </FormModal>
      )}
    </p>
  );
}

type FormProps = { draft: Draft; first: Draft; event?: EventType };

function DraftForm({ draft, first, event }: FormProps) {
  const { change, done, block, freeTimes } = useDraft();
  const { refresh, goTo } = useCalendar();
  const { clubs } = useSchedule();
  const toast = useToast();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [status, setStatus] = useState<"writing" | "saving" | { problem: string }>("writing");

  const isNew = !event;
  const source = event && sourceOf(event);
  const host = hostOf(draft, event);
  const errors = check(draft, first, isNew);
  const shown: Partial<typeof errors> = showErrors ? errors : {};
  const { startDate } = draft.when;

  // The calendar beside it shows that day.
  useEffect(() => {
    // While a year is typed, it is the year 2 first.
    if (startDate >= "2000") goTo(fromKey(startDate));
  }, [startDate, goTo]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (Object.values(errors).some(Boolean)) {
      flushSync(() => setShowErrors(true));
      form.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus();
      return;
    }
    setStatus("saving");
    try {
      const id = event?.id ?? (await createEvent(toCreate(draft))).event_id;
      if (event) await updateEvent(id, toUpdate(draft, first));
      if ((draft.picture ?? null) !== (first.picture ?? null)) {
        // The event itself is saved by now.
        await savePicture(id, draft.picture ?? null).catch((error) => {
          console.error("Failed to save the poster", error);
          toast({ message: "Couldn't upload your poster. Edit the event to try again." });
        });
      }
      done();
      refresh();
      const repeats = draft.repeat?.choice !== "none";
      // Back would lead to a form with nothing in it.
      router.replace(pathOf({ kind: "event", id, day: repeats ? startDate : undefined })!);
    } catch (error) {
      console.error("Failed to save the event", error);
      const { status: code = 0, answer } = error instanceof ApiError ? error : new ApiError();
      const reason = answer?.error?.includes("already exists") ? EXISTS : REASONS[code];
      const again = `Couldn't ${isNew ? "publish" : "save"} the event. Try again.`;
      setStatus({ problem: reason ?? again });
    }
  };

  // Until it has a time, its poster keeps the one that it began with.
  const poster = posterOf(
    isTimed(draft)
      ? draft
      : { ...first, title: draft.title, poster: draft.poster, picture: draft.picture },
  );

  return (
    <form ref={form} noValidate className="pt-1" onSubmit={(e) => void save(e)}>
      <div className="flex items-end gap-3.5">
        <div className="w-[190px] min-w-0 max-md:w-[150px]">
          <Poster
            event={poster}
            mark={
              host && (
                <PosterMark {...host} logo={clubs.find((club) => club.org_id === host.id)?.logo} />
              )
            }
          />
        </div>
        <div className="flex min-w-0 flex-col items-start gap-2">
          <UploadPoster draft={draft} isNew={isNew} />
          <Button
            variant="outline"
            className="whitespace-nowrap"
            onClick={() =>
              change(draft.picture ? { picture: null } : { poster: anotherPoster(poster) })
            }
          >
            {draft.picture ? "Remove poster" : "Shuffle poster"}
          </Button>
        </div>
      </div>
      <textarea
        rows={1}
        aria-label="Event name"
        aria-invalid={shown.title ? true : undefined}
        aria-describedby={shown.title && "draft-title"}
        placeholder="Event name"
        autoFocus={isNew}
        autoComplete="off"
        className="title mb-0.5 mt-4 block w-full resize-none rounded bg-transparent !leading-[30px] [field-sizing:content] placeholder:text-faint"
        value={draft.title}
        // It can be several lines high, but it is one line of text.
        onChange={(e) => change({ title: e.target.value.replaceAll("\n", " ") })}
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
      />
      {shown.title && (
        <p id="draft-title" className="text-now">
          {shown.title}
        </p>
      )}
      {isNew ? (
        <DraftHosts value={draft.category} onChange={(category) => change({ category })} />
      ) : (
        host && (
          <>
            <p className="flex h-[30px] items-center gap-[7px] pt-1.5 font-semibold">
              <HostName {...host} />
            </p>
            <CategoryChoice
              value={draft.category?.id ?? Number(event.category_id)}
              onChange={(category) => change({ category })}
            />
          </>
        )
      )}
      {event?.recurrence_rule && <p className="mt-2 text-muted">Changes apply to every date.</p>}
      {event && source && (
        <p className="mt-2 text-muted">
          {`This event comes from ${source}. After you change it here, it no longer updates from there.`}
        </p>
      )}

      <div className="mt-4 grid gap-[11px]">
        <DraftWhen draft={draft} eventId={event?.id} error={shown.when} onChange={change} />
        {freeTimes && block && (
          <DraftFollowers times={freeTimes} start={block.start} end={block.end} />
        )}
        <label className="grid grid-cols-[22px_minmax(0,1fr)] items-start">
          <Icon name="pin" className="mt-px text-faint" />
          <span>
            <input
              aria-label="Location"
              aria-invalid={shown.location ? true : undefined}
              aria-describedby={shown.location && "draft-place"}
              placeholder="Add a location"
              autoComplete="off"
              className="w-full rounded bg-transparent font-semibold placeholder:text-faint max-md:text-16 max-md:leading-[18px]"
              value={draft.location}
              onChange={(e) => change({ location: e.target.value })}
            />
            {shown.location && (
              <span id="draft-place" className="block text-now">
                {shown.location}
              </span>
            )}
          </span>
        </label>
        {/* Once there is a place, a room is not what is missing. */}
        {!draft.location.trim() && (
          <p className="-mt-1.5 ml-[22px] text-muted">
            <a href={BOOK_A_ROOM} target="_blank" rel="noopener noreferrer" className={LINK}>
              Book a room on 25Live
            </a>
            <span className="block text-faint">Request at least 2 business days ahead</span>
          </p>
        )}
      </div>

      <DraftOptions
        draft={draft}
        first={first}
        errors={shown}
        hostName={host?.name}
        onChange={change}
      />
      <div className="mt-1.5 flex">
        <Button
          variant="primary"
          size="lg"
          type="submit"
          className={MAIN}
          disabled={status === "saving"}
        >
          {isNew ? "Publish" : "Save"}
        </Button>
      </div>
      {isNew && !host && (
        <p className="mt-2 text-faint">Anyone can see this event and your name.</p>
      )}
      {typeof status === "object" && (
        <p role="alert" className="mt-2 text-now">
          {status.problem}
        </p>
      )}
      {event && <DeleteEvent event={event} />}
    </form>
  );
}

/** An event being written: its poster as it will be, and beside it its place in the week. */
export default function DraftPanel() {
  const { writing } = useDraft();
  if (!writing) return null;
  return <DraftForm key={writing.event?.id ?? "new"} {...writing} />;
}
