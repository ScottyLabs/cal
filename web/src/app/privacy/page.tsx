import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Privacy" };

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="heading">{title}</h2>
      <div className="mt-1.5 space-y-2 text-15 leading-[22px] text-muted">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-[620px] px-[22px] pb-16 pt-12 max-md:px-[18px] max-md:pt-6">
      <h1 className="num text-40 leading-10 tracking-tight">Privacy</h1>
      <p className="mt-3 text-17 leading-6">
        CMU Cal is made by ScottyLabs, a student group at Carnegie Mellon. It keeps what it needs to
        show your calendar, and nothing is sold or used for ads.
      </p>
      <Part title="What we store">
        <p>Your name, email and Andrew ID, from your CMU sign-in.</p>
        <p>The courses, sections and clubs you follow, and the events you're going to.</p>
        <p>Events you host, requests to manage a club, and feedback you send.</p>
      </Part>
      <Part title="What other people see">
        <p>
          Other students never see what you follow or where you're going. Events only show how many
          people are going.
        </p>
        <p>
          When you sign up for an event on CMU Cal, its hosts see your name and email. We tell you
          before you sign up.
        </p>
        <p>If you host an event under your own name, anyone can see your name on it.</p>
        <p>
          If you respond to a "Find a time" link, people with that link can see your name and when
          you're free, but not your classes or events.
        </p>
        <p>
          Clubs can see when their followers are free, as rounded numbers and only with 10 or more
          followers.
        </p>
      </Part>
      <Part title="Google Calendar">
        <p>
          If you connect Google Calendar, we add a CMU Cal calendar to your account and keep it up
          to date. Events from your other calendars are only shown to you and never stored. If you
          add them to a "Find a time" response, we store the times you're busy, but not what the
          events are. You can disconnect at any time from the account menu.
        </p>
      </Part>
      <Part title="Email">
        <p>
          We email you when you sign up for an event, when an event you're going to is moved or
          canceled, when its hosts send a message, and when a time is chosen for an event you
          responded to. We also email you about requests to manage a page and invites to co-host.
          Hosts get the number of sign-ups the evening before, and can turn that off. Reminders are
          off until you turn them on.
        </p>
      </Part>
      <Part title="Files you upload">
        <p>
          An AI service reads images of your schedule and of posters to fill in the details. PDFs
          are read without AI, and we don't keep your schedule. A poster stays with its event, and
          anyone who can see the event can see it.
        </p>
      </Part>
      <Part title="Page views">
        <p>
          We count page views with PostHog to see what gets used. We don't record clicks or your
          screen.
        </p>
      </Part>
      <Part title="Delete your data">
        <p>
          Choose Send feedback in the account menu and ask us to delete your account. We remove
          everything above.
        </p>
      </Part>
    </article>
  );
}
