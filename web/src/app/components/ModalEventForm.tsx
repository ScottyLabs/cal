"use client";

import { type FormEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { FiPlus } from "react-icons/fi";
import { useToast } from "~/context/ToastContext";
import { useOpen } from "../hooks/useOpen";
import { openOf } from "../utils/open";
import { useCalendar } from "~/context/CalendarContext";
import { useEventState } from "../../context/EventStateContext";
import type { EventType } from "../types/EventType";
import { createEvent, fetchEvent, updateEvent } from "../utils/api/events";
import { formatTimeRange } from "../utils/dateService";
import { hasPage, toSession } from "../utils/event";
import {
  DAYS,
  fromRule,
  lastPossibleDay,
  moveDays,
  noRepeat,
  type Repeat,
  toRule,
  untilOf,
} from "../utils/recurrence";
import type { CategoryOrg } from "../utils/types";
import {
  endsBeforeStart,
  isComplete,
  moveEndDate,
  moveEndTime,
  moveStart,
  thisEvening,
  setAllDay,
  toInstants,
  type When,
  whenOf,
} from "../utils/when";
import HostFields, { defaultCategory } from "./HostFields";
import Modal from "./Modal";
import RepeatFields from "./RepeatFields";
import TagInput from "./TagInput";
import Button from "./ui/Button";
import Field, { inputClass } from "./ui/Field";

type Props = { onClose: () => void } & (
  | {
      /** Where this person may post. */
      categories: CategoryOrg[];
      selectedCategory?: CategoryOrg;
      event?: undefined;
      tags?: undefined;
    }
  | {
      /** Edits this event, as `fetchEvent` returns it. */
      event: EventType;
      tags: { name: string }[];
      categories?: undefined;
      selectedCategory?: undefined;
    }
);

type Draft = {
  title: string;
  category?: CategoryOrg;
  when: When;
  timeZone: string;
  /** Null when the event repeats in a way that this form has no controls for. */
  repeat: Repeat | null;
  location: string;
  description: string;
  link: string;
  tags: string[];
};

const CAMPUS_ZONES = new Map([
  ["America/New_York", "Pittsburgh"],
  ["Asia/Qatar", "Doha"],
  ["Africa/Kigali", "Kigali"],
]);

// Someone who plans a Pittsburgh meeting from home over break still means Pittsburgh time.
function campusZone() {
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return CAMPUS_ZONES.has(here) ? here : "America/New_York";
}

function firstDraft({ event, tags, categories, selectedCategory }: Props): Draft {
  if (!event) {
    const timeZone = campusZone();
    const when = thisEvening(timeZone);
    return {
      title: "",
      category: selectedCategory ?? defaultCategory(categories),
      when,
      timeZone,
      repeat: noRepeat(when.startDate),
      location: "",
      description: "",
      link: "",
      tags: [],
    };
  }
  const timeZone = event.event_timezone ?? "America/New_York";
  const when = whenOf(event, timeZone);
  return {
    title: event.title,
    when,
    timeZone,
    repeat: event.recurrence_rule
      ? fromRule(event.recurrence_rule, when.startDate, timeZone)
      : noRepeat(when.startDate),
    location: event.location,
    description: event.description ?? "",
    link: hasPage(event) ? event.source_url! : "",
    tags: tags.map((tag) => tag.name.toLowerCase()),
  };
}

const withScheme = (link: string) =>
  !link || /^https?:\/\//i.test(link) ? link : `https://${link}`;

function repeatError(repeat: Repeat, startDate: string): string | undefined {
  if (repeat.choice === "none") return;
  if (startDate > lastPossibleDay()) return "Only events in the next 6 months can repeat.";
  if (repeat.choice === "custom") {
    const { interval, frequency, days } = repeat.custom;
    const firstDay = new Date(startDate).getUTCDay();
    if (!Number.isInteger(interval) || interval < 1) return "Say how often it repeats.";
    if (frequency === "WEEKLY" && !days.includes(firstDay)) {
      return `The first date is a ${DAYS[firstDay]}. Pick that day too, or change the date.`;
    }
    if (repeat.ends === "after") {
      return repeat.count >= 1 && repeat.count <= 200 ? undefined : "Choose 1 to 200 times.";
    }
  }
  const until = untilOf(repeat, startDate);
  if (!until) return "Choose a last date.";
  if (until > lastPossibleDay()) return "Choose a last date in the next 6 months.";
  if (until < startDate) return "The last date is before the first.";
}

function check(draft: Draft, first: Draft, isNew: boolean) {
  const { title, category, when, repeat, location, link } = draft;
  const started = when.startDate && (when.allDay || when.startTime);
  const moved = when.startDate !== first.when.startDate;
  return {
    title: title.trim() ? undefined : "Give it a title.",
    host: category || !isNew ? undefined : "Choose who hosts it.",
    start: started ? undefined : "Choose when it starts.",
    end: !started
      ? undefined
      : !isComplete(when)
        ? "Choose when it ends."
        : endsBeforeStart(when)
          ? "The end is before the start."
          : undefined,
    // A series that was fine until now is only checked again when it changes.
    repeat:
      started && repeat && (isNew || moved || repeat !== first.repeat)
        ? repeatError(repeat, when.startDate)
        : undefined,
    location: location.trim() ? undefined : "Say where, or that it is online or to be announced.",
    link:
      !link.trim() || /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(withScheme(link.trim()))
        ? undefined
        : "That is not a web address.",
  };
}

/** Adds an event, or edits one. */
export default function ModalEventForm(props: Props) {
  const { event, onClose } = props;
  const isNew = !event;
  const { openUploadLink } = useEventState();
  const { show } = useOpen();
  const { refresh } = useCalendar();
  const toast = useToast();

  const [first] = useState(() => firstDraft(props));
  const [draft, setDraft] = useState(first);
  const [showErrors, setShowErrors] = useState(false);
  const [status, setStatus] = useState<"editing" | "saving" | "failed">("editing");
  // What to do once the person agrees to lose what they typed.
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const [details, setDetails] = useState<"closed" | "open" | "opened">(
    first.description || first.link || first.tags.length > 0 ? "open" : "closed",
  );
  const form = useRef<HTMLFormElement>(null);

  const set = (change: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...change }));
  const { when, timeZone, repeat } = draft;
  const errors = check(draft, first, isNew);
  const shown: Partial<typeof errors> = showErrors ? errors : {};
  const whenIsValid = !errors.start && !errors.end;

  const setStart = (change: { startDate?: string; startTime?: string }) =>
    setDraft((prev) => {
      const next = moveStart(prev.when, change);
      return {
        ...prev,
        when: next,
        repeat: prev.repeat && moveDays(prev.repeat, prev.when.startDate, next.startDate),
      };
    });

  const leave = (go: () => void) => {
    if (status === "saving") return;
    if (JSON.stringify(draft) === JSON.stringify(first)) go();
    else setLeaving({ go });
  };

  const save = async () => {
    const instants = toInstants(when, timeZone);
    const fields = {
      title: draft.title.trim(),
      ...instants,
      is_all_day: when.allDay,
      event_timezone: timeZone,
      location: draft.location.trim(),
      description: draft.description.trim(),
    };
    const link = withScheme(draft.link.trim());
    const rule =
      repeat && repeat.choice !== "none" ? toRule(repeat, when.startDate, timeZone) : null;

    if (isNew) {
      const { event_id } = await createEvent({
        ...fields,
        source_url: link,
        org_id: draft.category!.org_id,
        category_id: draft.category!.id,
        event_tags: draft.tags,
        ...(rule
          ? {
              recurrence: "RECURRING",
              recurrence_data: { ...rule, start_datetime: instants.start_datetime },
            }
          : { recurrence: "ONETIME" }),
      });
      return event_id;
    }

    const rescheduled =
      JSON.stringify([when, timeZone]) !== JSON.stringify([first.when, first.timeZone]);
    await updateEvent(event.id, {
      // An imported event keeps the link to its feed.
      updated_event: { ...fields, ...(draft.link !== first.link && { source_url: link }) },
      updated_tags: draft.tags.map((name) => ({ name })),
      ...(repeat && (repeat !== first.repeat || rescheduled) && { updated_recurrence: rule }),
    });
    return event.id;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (Object.values(errors).some(Boolean)) {
      flushSync(() => setShowErrors(true));
      form.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus();
      return;
    }
    setStatus("saving");
    try {
      const id = await save();
      onClose();
      refresh();
      toast({
        message: isNew ? "Event added" : "Event saved",
        action: {
          label: "View",
          onClick: () => void fetchEvent(id).then((saved) => show(openOf(toSession(saved)))),
        },
      });
    } catch (err) {
      console.error("Failed to save the event:", err);
      setStatus("failed");
    }
  };

  const submitLabel = isNew ? "Add event" : "Save";
  const footer = leaving ? (
    <>
      <p className="mr-auto self-center text-sm">
        {isNew ? "Discard this event?" : "Discard your changes?"}
      </p>
      <Button autoFocus onClick={() => setLeaving(null)}>
        Keep editing
      </Button>
      <Button variant="danger" onClick={leaving.go}>
        Discard
      </Button>
    </>
  ) : (
    <>
      {status === "failed" ? (
        <p role="alert" className="mr-auto self-center text-[13px] text-now">
          Could not {isNew ? "add" : "save"} the event. Try again.
        </p>
      ) : (
        isNew && (
          <Button
            variant="quiet"
            className="-ml-3.5 mr-auto"
            onClick={() =>
              leave(() => {
                onClose();
                openUploadLink(draft.category);
              })
            }
          >
            Import calendar
          </Button>
        )
      )}
      <Button onClick={() => leave(onClose)}>Cancel</Button>
      <Button variant="primary" type="submit" form="event-form" disabled={status === "saving"}>
        {submitLabel}
      </Button>
    </>
  );

  return (
    <Modal
      show
      onClose={() => leave(onClose)}
      title={isNew ? "Add event" : "Edit event"}
      footer={footer}
    >
      <form
        id="event-form"
        ref={form}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => void submit(e)}
      >
        {event?.recurrence_rule && (
          <p className="text-[13px] text-muted">
            This event repeats. What you change here changes on all of its dates, past ones too.
          </p>
        )}
        {event?.calendar_source_id && (
          <p className="text-[13px] text-muted">
            This event was imported from a calendar. Importing that calendar again can undo your
            changes.
          </p>
        )}

        <Field label="Title" error={shown.title}>
          {(control) => (
            <input
              {...control}
              data-autofocus
              className={inputClass}
              value={draft.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          )}
        </Field>

        {props.categories ? (
          <HostFields
            categories={props.categories}
            value={draft.category}
            onChange={(category) => set({ category })}
            error={shown.host}
          />
        ) : (
          <div className="text-sm">
            <p className="mb-1.5 font-medium">Host</p>
            <p>{event!.org}</p>
          </div>
        )}

        <Field label={event?.recurrence_rule ? "First date starts" : "Starts"} error={shown.start}>
          {(control) => (
            <div className="flex gap-2">
              <input
                {...control}
                type="date"
                className={inputClass}
                value={when.startDate}
                onChange={(e) => setStart({ startDate: e.target.value })}
              />
              {!when.allDay && (
                <input
                  type="time"
                  aria-label="Start time"
                  className={inputClass}
                  value={when.startTime}
                  onChange={(e) => setStart({ startTime: e.target.value })}
                />
              )}
            </div>
          )}
        </Field>

        <Field
          label="Ends"
          error={shown.end}
          hint={
            whenIsValid &&
            formatTimeRange(
              toInstants(when, timeZone).start_datetime,
              toInstants(when, timeZone).end_datetime,
              timeZone,
              when.allDay,
            )
          }
        >
          {(control) => (
            <div className="flex gap-2">
              <input
                {...control}
                type="date"
                className={inputClass}
                min={when.startDate}
                value={when.endDate}
                onChange={(e) => set({ when: moveEndDate(when, e.target.value) })}
              />
              {!when.allDay && (
                <input
                  type="time"
                  aria-label="End time"
                  className={inputClass}
                  value={when.endTime}
                  onChange={(e) => set({ when: moveEndTime(when, e.target.value) })}
                />
              )}
            </div>
          )}
        </Field>

        <label className="flex items-center gap-2 self-start text-sm">
          <input
            type="checkbox"
            className="h-4 w-4 accent-ink"
            checked={when.allDay}
            onChange={(e) => set({ when: setAllDay(when, e.target.checked) })}
          />
          All day
        </label>

        {repeat ? (
          when.startDate && (
            <RepeatFields
              repeat={repeat}
              startDate={when.startDate}
              onChange={(next) => set({ repeat: next })}
              error={shown.repeat}
            />
          )
        ) : (
          <p className="text-[13px] text-muted">
            It repeats in a way that can only be changed in the calendar it came from.
          </p>
        )}
        {event?.recurrence_rule && repeat?.choice === "none" && (
          <p className="-mt-2 text-[13px] text-muted">Only the first date stays.</p>
        )}

        <Field label="Where" error={shown.location}>
          {(control) => (
            <input
              {...control}
              className={inputClass}
              placeholder="DH 2210"
              value={draft.location}
              onChange={(e) => set({ location: e.target.value })}
            />
          )}
        </Field>

        {details === "closed" ? (
          <Button
            variant="quiet"
            className="-ml-3.5 self-start"
            onClick={() => setDetails("opened")}
          >
            <FiPlus aria-hidden size={16} />
            Description, link, tags
          </Button>
        ) : (
          <>
            <Field label="Description">
              {(control) => (
                <textarea
                  {...control}
                  autoFocus={details === "opened"}
                  rows={4}
                  className={inputClass}
                  value={draft.description}
                  onChange={(e) => set({ description: e.target.value })}
                />
              )}
            </Field>
            <Field label="Registration link" error={shown.link}>
              {(control) => (
                <input
                  {...control}
                  type="url"
                  className={inputClass}
                  value={draft.link}
                  onChange={(e) => set({ link: e.target.value })}
                />
              )}
            </Field>
            <TagInput tags={draft.tags} onChange={(tags) => set({ tags })} />
            <Field label="Time zone">
              {(control) => (
                <select
                  {...control}
                  className={inputClass}
                  value={timeZone}
                  onChange={(e) => set({ timeZone: e.target.value })}
                >
                  {[...CAMPUS_ZONES].map(([zone, city]) => (
                    <option key={zone} value={zone}>
                      {city}
                    </option>
                  ))}
                  <optgroup label="Elsewhere">
                    {Intl.supportedValuesOf("timeZone")
                      .filter((zone) => !CAMPUS_ZONES.has(zone))
                      .map((zone) => (
                        <option key={zone} value={zone}>
                          {zone.replaceAll("_", " ")}
                        </option>
                      ))}
                  </optgroup>
                </select>
              )}
            </Field>
          </>
        )}
      </form>
    </Modal>
  );
}
