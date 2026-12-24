"use client";

import { type FormEvent, useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { useUser } from "~/context/UserContext";
import { fetchImport, previewIcalLink, readIcalLink } from "../utils/api/events";
import { feedUrl } from "../utils/calendarLink";
import type { CalendarPreview, CategoryOrg } from "../utils/types";
import HostFields, { defaultCategory } from "./HostFields";
import Modal from "./Modal";
import Button from "./ui/Button";
import Field, { inputClass } from "./ui/Field";

type Props = {
  categories: CategoryOrg[];
  selectedCategory?: CategoryOrg;
  onClose: () => void;
};

type Step =
  | { name: "link"; error?: string }
  | { name: "checking" }
  | { name: "found"; found: CalendarPreview; error?: string }
  | { name: "importing"; found: CalendarPreview; sourceId?: number }
  | { name: "done"; events: number };

const count = (events: number) => `${events} ${events === 1 ? "event" : "events"}`;

// The API words its 400s for people.
const reason = (err: unknown, otherwise: string) =>
  isAxiosError<{ error?: string }>(err) && err.response?.status === 400
    ? (err.response.data.error ?? otherwise)
    : otherwise;

/** Copies the events of a public calendar: paste a link, see what is in it, import. */
export default function ModalEventLink({ categories, selectedCategory, onClose }: Props) {
  const [category, setCategory] = useState(selectedCategory ?? defaultCategory(categories));
  const [link, setLink] = useState("");
  const [step, setStep] = useState<Step>({ name: "link" });
  const [showErrors, setShowErrors] = useState(false);
  const { reloadSchedule } = useUser();

  const payload = () => ({
    gcal_link: feedUrl(link),
    org_id: category!.org_id,
    category_id: category!.id,
  });

  const look = async (e: FormEvent) => {
    e.preventDefault();
    setShowErrors(true);
    if (!category || !link.trim()) return;
    setStep({ name: "checking" });
    try {
      const { data: found } = await previewIcalLink(payload());
      setStep(
        found.events
          ? { name: "found", found }
          : { name: "link", error: "That calendar has no events from the past year or later." },
      );
    } catch (err) {
      console.error("Failed to read the calendar:", err);
      setStep({ name: "link", error: reason(err, "Could not read that calendar. Try again.") });
    }
  };

  const start = async (found: CalendarPreview) => {
    setStep({ name: "importing", found });
    try {
      const { data } = await readIcalLink(payload());
      setStep({ name: "importing", found, sourceId: data.calendar_source_id });
    } catch (err) {
      console.error("Failed to start the import:", err);
      setStep({ name: "found", found, error: "Could not import the events. Try again." });
    }
  };

  useEffect(() => {
    if (step.name !== "importing" || !step.sourceId) return;
    const { found, sourceId } = step;
    const timer = setInterval(() => {
      fetchImport(sourceId)
        .then(({ status, events }) => {
          if (status === "ok") {
            setStep({ name: "done", events });
            void reloadSchedule();
          }
          if (status === "error") {
            setStep({ name: "found", found, error: "The import failed. No events were added." });
          }
        })
        // The import goes on without us, so ask again.
        .catch((err) => console.error("Failed to check the import:", err));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, reloadSchedule]);

  const place = category && `${category.organization_name}, ${category.name}`;
  const enteringLink = step.name === "link" || step.name === "checking";
  const linkError =
    step.name === "link" && showErrors
      ? (step.error ?? (link.trim() ? undefined : "Paste the calendar's link."))
      : undefined;

  const footer = enteringLink ? (
    <>
      <Button onClick={onClose}>Cancel</Button>
      <Button
        variant="primary"
        type="submit"
        form="import-form"
        disabled={step.name === "checking"}
      >
        {step.name === "checking" ? "Looking..." : "Find events"}
      </Button>
    </>
  ) : step.name === "done" ? (
    <Button variant="primary" onClick={onClose}>
      Done
    </Button>
  ) : (
    <>
      <Button disabled={step.name === "importing"} onClick={() => setStep({ name: "link" })}>
        Back
      </Button>
      <Button
        variant="primary"
        disabled={step.name === "importing"}
        onClick={() => void start(step.found)}
      >
        {step.name === "importing" ? "Importing..." : `Import ${count(step.found.events)}`}
      </Button>
    </>
  );

  return (
    <Modal show onClose={onClose} title="Import calendar" footer={footer}>
      {enteringLink ? (
        <form
          id="import-form"
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => void look(e)}
        >
          <p className="text-sm text-muted">
            Copies the events of a public calendar here. After you change something there, sync it
            in Manage clubs.
          </p>
          <Field
            label="Calendar link"
            error={linkError}
            hint="In Google Calendar, open the calendar's settings, turn on Make available to public, and copy its link."
          >
            {(control) => (
              <input
                {...control}
                data-autofocus
                type="url"
                className={inputClass}
                placeholder="https://calendar.google.com/..."
                value={link}
                onChange={(e) => {
                  setLink(e.target.value);
                  setShowErrors(false);
                }}
              />
            )}
          </Field>
          <HostFields
            categories={categories}
            value={category}
            onChange={setCategory}
            error={showErrors && !category ? "Choose who hosts these events." : undefined}
          />
        </form>
      ) : (
        <div role="status" className="flex flex-col gap-1 text-sm">
          {step.name === "done" ? (
            <p>
              {count(step.events)} from this calendar {step.events === 1 ? "is" : "are"} now in{" "}
              {place}.
            </p>
          ) : (
            <>
              <p className="text-base font-medium">{step.found.name || "Your calendar"}</p>
              <p>
                {count(step.found.events)}
                {step.found.titles.length > 0 && `: ${step.found.titles.join(", ")}`}
                {step.found.events > step.found.titles.length && "..."}
              </p>
              {step.found.too_old > 0 && (
                <p className="text-muted">
                  {count(step.found.too_old)} from over a year ago will be left out.
                </p>
              )}
              <p className="text-muted">They will be added to {place}.</p>
              {step.name === "importing" && (
                <p className="text-muted">You can close this, the import goes on.</p>
              )}
              {step.name === "found" && step.error && (
                <p role="alert" className="mt-2 text-danger-text">
                  {step.error}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
