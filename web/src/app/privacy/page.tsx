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
        <p>
          Your name, email and Andrew ID, from your CMU sign-in. If someone adds you to a club or
          invites you to host an event before that, we store the Andrew ID they entered.
        </p>
        <p>
          The courses, sections and clubs you follow, the events you're going to, and what you
          answer when hosts ask questions at sign-up. We delete those answers if you give up your
          spot, and otherwise a year after the event.
        </p>
        <p>
          Events you host and their posters, messages you send to guests, requests to manage a club,
          and feedback you send.
        </p>
        <p>When you check in at an event, or a host checks you in.</p>
        <p>When you're busy, if you respond to a "Find a time" link.</p>
        <p>
          Which emails and updates you got. We delete those and canceled events after 90 days, and
          "Find a time" links 30 days after their last day.
        </p>
      </Part>
      <Part title="What other people see">
        <p>
          Other students never see what you follow or where you're going. Events only show how many
          people are going.
        </p>
        <p>
          When you sign up for an event on CMU Cal, its hosts see your name and email, and what you
          answer if they ask questions. They can see it for a year after the event. We tell you
          before you sign up, and again if a co-host joins later.
        </p>
        <p>
          If you check in at the door, the hosts see when. Their screen there shows your first name
          and the first letter of your last name for a few seconds. Nobody else can see who came.
        </p>
        <p>
          If you host an event under your own name, anyone who can see the event can see your name
          on it.
        </p>
        <p>
          Only people with the link can see an event that isn't listed. ScottyLabs members who
          maintain CMU Cal can open and edit any event. They don't see who signed up, unless they
          are added to the people who manage the club or course.
        </p>
        <p>
          If you report wrong details of an event, its hosts see your report without your name. If
          you report something as inappropriate or unsafe, only the CMU Cal team sees it. The team
          sees all reports and feedback with your name.
        </p>
        <p>
          If you respond to a "Find a time" link, people with that link can see your name, whether
          you've added classes, and when you're free at the times you were asked about. They can't
          see what your classes or events are. Once the days are over, nobody can see it.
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
          events are. You can disconnect at any time from the account menu. Signing out also
          disconnects Google Calendar in that browser.
        </p>
      </Part>
      <Part title="Email">
        <p>
          We email you when you sign up for an event or get a spot, when an event you're going to is
          moved or canceled, when its hosts send a message or a co-host joins, and when a time is
          chosen for an event you responded to. We also email you when someone invites you to host
          an event or to manage your club, and when your own request is answered.
        </p>
        <p>
          Hosts also get the number of people coming, and can turn that off. All other emails are
          off until you turn them on.
        </p>
      </Part>
      <Part title="Files you upload">
        <p>
          An AI model from OpenAI reads images of your schedule and of posters to fill in the
          details. PDFs are read without AI. We don't keep the image or PDF of your schedule. A
          poster stays with its event, also after it's canceled, and anyone who can see the event
          can see it.
        </p>
      </Part>
      <Part title="Page views">
        <p>
          We use PostHog to count page views. It gets the page, the site you came from and the type
          of your browser, but not your name or anything that recognizes you the next time. We don't
          record clicks or your screen.
        </p>
      </Part>
      <Part title="Other companies">
        <p>
          Our database is hosted by Supabase, and everything you load or send goes through
          Cloudflare. Sentry gets a report when something breaks on our server, without your name.
        </p>
        <p>
          Club logos come from TartanConnect, and we keep copies of them. Until a logo is copied,
          your browser loads it from there. CampusGroups, the company that runs TartanConnect, can
          then see your IP address, but not which page you're on.
        </p>
      </Part>
      <Part title="Delete your data">
        <p>
          Choose Delete account in the account menu. We delete everything above from CMU Cal right
          away, and cancel the events you host. Events you wrote for a club stay with the club.
          Copies can remain in backups of our database and in past page views.
        </p>
        <p>
          If Google Calendar is connected, we also remove the CMU Cal calendar from your Google
          account. Otherwise, you can delete it in Google Calendar.
        </p>
        <p>
          For 90 days we keep a code that isn't your name or Andrew ID, so that a device where
          you're still signed in doesn't create your account again.
        </p>
      </Part>
    </article>
  );
}
