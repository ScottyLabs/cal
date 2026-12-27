/** What CMU Cal does in a Google account. */
export default function GoogleAccess() {
  return (
    <dl className="space-y-4">
      <div>
        <dt className="font-semibold">Sync to Google Calendar</dt>
        <dd className="mt-0.5 text-muted">
          Your classes and events are added to a new calendar called CMU Cal. Your other calendars
          stay unchanged.
        </dd>
      </div>
      <div>
        <dt className="font-semibold">Show your Google events</dt>
        <dd className="mt-0.5 text-muted">
          See events from the calendars you choose next to your classes. Only you can see them, and
          they are never stored.{" "}
          <a href="/privacy" target="_blank" className="underline underline-offset-2">
            Privacy
          </a>
        </dd>
      </div>
    </dl>
  );
}
