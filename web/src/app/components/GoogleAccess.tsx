import { textLink } from "./ui/links";

/** What CMU Cal does in a Google account. */
export default function GoogleAccess() {
  return (
    <dl className="space-y-4">
      <div>
        <dt className="font-semibold">Sync to Google Calendar</dt>
        <dd className="mt-0.5 text-muted">
          Adds the classes and events you're going to as a new calendar, CMU Cal. Your other
          calendars won't change.
        </dd>
      </div>
      <div>
        <dt className="font-semibold">Show your Google events</dt>
        <dd className="mt-0.5 text-muted">
          Choose which of your calendars to show in CMU Cal. Only you can see their events, and we
          never store them.{" "}
          <a href="/privacy" target="_blank" className={textLink}>
            Privacy
          </a>
        </dd>
      </div>
    </dl>
  );
}
