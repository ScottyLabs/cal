# The next stage

The one list for the stage that starts in January 2027: what we build, why, where it lives, how, and how far it is. [vision.md](vision.md) says what the app is for and [design.md](design.md) how it looks. Both win over this page. Keep the status up to date in the same pull request that changes it, and delete this page when everything in it is done.

## The idea

The app draws time well. This stage lets it draw **place**, lets a host run a whole event, and lets the app speak to people when they are not looking.

| Step of the vision | What this stage adds |
| -- | -- |
| See | Campus at any hour, as a map that lights up |
| Go | A place you can pick, picture and walk to. Sign-ups with a limit and a waitlist |
| Return | Emails: you're signed up, it moved, your week on Sunday |
| Belong | A club's page is run on that page, by its own people |

## Rules for this stage

1. **Foundations, not additions.** Each part below changes one thing the app already has. If something needs a new button on a screen that is already good, redesign the screen or leave it out.
1. **Every part removes something.** It is written under "Replaces".
1. **Quiet until it matters.** The walk between two classes shows when it is too far, not every time.
1. **Hand off what others do better.** CMU Maps has floor plans and directions, 25Live has rooms. We link there.
1. **Works for a class, a club and a student alike.**
1. **Nothing is automatic that a person did not ask for.** Optional email is off until someone turns it on.

## Status

| # | Part | Status | Waits for |
| -- | -- | -- | -- |
| 1 | Place | Built |  |
| 2 | Campus map | Built |  |
| 3 | Sign-ups | Built |  |
| 4 | Changing one date, canceling | Built |  |
| 5 | Email | Built, waits for its settings | governance, see below |
| 6 | A club's page, run in place | Built |  |
| 7 | Courses: finals and what it is about | Built | the exam schedule, by March 1 |
| 8 | Weekly email | Built, off | 5, and a yes from devops, then `EMAIL_WEEK=on` |
| 9 | Focus: your day as a living poster | Live soon |  |
| 10 | Share your week, with names, times and places | Live soon |  |
| 11 | Setup ends with somewhere to go | Built |  |
| 12 | Posters for real walls | Built |  |
| 13 | Find a time | Built |  |
| 14 | Updates | Built |  |

In this order. 3 and 4 come before email because they decide what there is to say.

## 1. Place

![Place in an event, in the form, and in a day](images/next-place.png)

**What people get**

- An event shows where it is: the building in the color of its host, on our own drawing of campus, with its neighbors named by their codes.
- The walk from where you will be before: "4 min walk from 15-122 in WEH". Without anything before it, only the place.
- When two things in your day are too far apart, the day says so in red, like an overlap: "12 min walk to TEP, 10 min break".
- A host types "doherty 12" and picks DH 1212. The map lights up the building while they choose. Anything else they type is kept as it is.

**Replaces** the plain text field, the "Book a room" note under it (now one of the choices), and the separate drawing of the hallway screen.

**How**

- A place stays text. The picker writes "DH 1212", which `utils/places.ts` already reads, also in imported events. So there is no new column, and old events get the map too.
- **Rooms** for the picker come from CMU Maps. A weekly job reads its buildings and rooms (about 7,800 without offices, because those can have the names of people) into a `places` table, and keeps the last good copy. The browser asks our own API, because CMU Maps only answers its own site. Outdoor places such as The Cut and Gesling Stadium are a short list of ours, since CMU Maps has none.
- **Walks** use the distances that CMU Maps gives between the doors of two buildings, read by the same job, at 80 meters a minute. Without a distance we say nothing. A straight line would be a guess.
- **Directions and floor plans** stay with CMU Maps. We link to a door, because the way into 24 buildings is only for people who are signed in there. Three buildings have no way on it at all and use Google Maps. (Done: links used to fail for these 24.)
- One `place/CampusMap` component from the outlines in `utils/campusMap.ts`, for the event, the picker, the map page, the hallway screen and the picture in an email.

## 2. Campus map

![Campus at 7:10 PM](images/next-map.png)

**What people get.** Events has a second view. It is a map with a time. Drag along the day and buildings light up as things start and go dark as they end. The bars show how much is on in every quarter of an hour. The side panel lists what is on at that time, by building. The same filters apply.

**Replaces** nothing on the list, and adds one word to it: "Map".

**How**

- `/events?view=map`, from the same data as the list (`useSessions`). Up to eight buildings get an ink of their own, by how much is on that day, so they keep it while the time moves. The rules are in `events/onCampus.ts`.
- Things without a known building are listed last, as "Other locations". Never guess a place.
- A slider for the keyboard and screen readers, in steps of 10 minutes. On a phone the map is on top and the list below.

## 3. Sign-ups

![Who can come, and what the host sees](images/next-host.png)

**What people get**

- One line in the form, "Who can come", in place of a switch: just show up, sign up here, or sign up on another site.
- Signing up here can have a number of spots and a last day. After the last spot there is a waitlist, and it moves up by itself.
- A host can ask up to three questions, with any answer, one of a few choices, or several of them. They are asked when someone signs up, and answers can be changed until sign-ups close.
- "Only people with the link" keeps an event off every list, and its link has a key that nobody can guess.
- The host sees how full it is, drawn as one mark for each spot, and the names below with their answers.

**Replaces** the "Guest list" switch and its explanation.

**How**

- New on `events`: `spots`, `signup_minutes`, `signup_url`, `is_listed`. The deadline is kept as so long before the start, so it moves along with the event. `guest_list` stays the fact that it asks for a sign-up.
- The waitlist is not stored. Everyone is in line by when they signed up, and the first `spots` are in. Someone leaves, or the host adds spots, and the next one is in. This needs the time of each answer (`answered_at` for one date, `saved_at` for a whole event), kept when an event moves.
- Two people for the last spot: lock the event while saving.
- An event with spots is signed up for one date at a time.
- `questions` are on `events`, each with an id, so that one keeps its answers when its text changes. `answers` are in the row that says that someone goes, `user_saved_events` for all dates and `going_dates` for one. So they move and split with the event, and are gone when the person leaves. Answers to a question that the host removes are deleted. The rules are in `models/questions.py`.
- `is_listed` is checked wherever events are read: calendar, campus, search, host pages, the hallway screen, the front page. One helper, and a test that goes through every route.

**At the door**

- The host opens a screen with a code, from two hours before the event until two hours after it. Guests scan it with their camera and are checked in, because they are signed in with CMU anyway. Nobody scans tickets.
- The key in the code is signed and not stored. There is another one every 10 seconds, and each is good for at most 30, so a photo of it is soon worth nothing. A friend at the door who sends one at once can still check someone in. Where that matters, a host checks people in by hand.
- Whoever scanned it in time gets a key with ten minutes to sign in or up. It is only in the tab of their phone and never in the address, so a link they send on has none.
- Someone who did not sign up does it there, also after sign-ups closed. When it is full, a host decides, and checks people in by hand on the guest list.
- `check_ins` has a row for each person and date, with the host who did it by hand. A correction of the day keeps it, but not a move to a day still to come. Only the people who run the event see who came.

**Not now:** approval of each guest, payment.

## 4. Changing one date, canceling

![Saving a change to one date, and canceling](images/next-dates.png)

**What people get**

- Saving a change to a weekly event asks which dates: only this one, or this and all later ones.
- One date can be canceled. It stays on the calendar of those who were going, crossed out.
- Both say how many people will hear about it, and take a message.

**Replaces** "Changes apply to every date" and "Delete event". Canceling an event nobody goes to removes it, so there is one word and one button.

**How**

- One date: `event_overrides` and `recurrence_exdates`, which imports already use. Later dates: end the series the day before and start another one with the same people going. All later dates are also those of the series that go on after that: what a host changes goes for them too, and what the host left alone stays as it is there. A new pattern ends where the next series begins.
- `cancellations` gets a `message`. It has a row for each date and person.
- `events.follows_id` says which series goes on with which, so that a link from before still leads to its date.
- An import that moves or cancels more than 5 events that people go to tells nobody, because it has probably read something wrong.
- An event from TartanConnect or a linked calendar keeps its rule: after a change here it no longer updates from there, and the form says so.

## 5. Email

![The weekly email, a sign-up and a change](images/next-mail.png)

**What people get**

| Email | To | Can be turned off |
| -- | -- | -- |
| You're signed up, or on the waitlist | the guest | no, they asked for it |
| You're in | the next on the waitlist | no |
| It moved, or it's canceled, with the message of the host | everyone going | no |
| A message to guests | everyone signed up | not yet. At most 3 a day for each event |
| Your request to manage a club was approved, or declined | who asked | no |
| Someone asked to manage your club | its admins. Without any nobody, and site admins see it in the app | no |
| Tomorrow: what, when, where | who turned it on | off until asked |
| How many are coming tomorrow | the host of a sign-up event | yes |

**The look.** An email is a small poster. One thing is large: the event's own poster, the new time, the dates of the week. The rest is two sizes of text on white. The poster and the map are pictures from our own site, so that Archivo shows in every app. Text uses Helvetica or Arial, because Gmail loads no fonts. Colors have to survive an app that turns them dark by itself.

**Replaces** the settings dialog that would come next: there is one place, "Email" in the account menu, with two switches, and a third for people who host.

**How**

- `emails` table as an outbox: to, subject, text, HTML, calendar file, state, attempts, next try, and a unique key so that nothing is sent twice. It is written in the same transaction as the change it is about.
- A thread like `services/calendar_sync.py` sends every 30 seconds, in production only, one person per message, with `smtplib`. Temporary errors are tried again for some hours.
- Changes within 5 minutes become one email.
- Jinja templates, always with a text version. Without the settings nothing is sent, and tests and development write the emails to a folder.
- "Add to calendar" is a link and an `.ics` file. It is not a meeting invitation, because we have our own answer to "are you going?".
- Links that change something open a page with a button. Mail scanners follow links by themselves.

## 6. A club's page, run in place

![The page of a club, as its people see it](images/next-club.png)

**What people get.** "Manage" on a club's page opens beside it, like everything else opens beside something. The page shows how many are going under each poster, and an empty poster to start a new event. The panel has calendars, people, about and logo. Two clubs can hold an event together, and it is on both pages. An event can be used again: same everything, a new date.

**Replaces** the separate `/manager` pages. What is left there is for site admins: requests and feedback.

**How**

- `manage/ManagePanel` opens with `?open=manage-ID` beside the page of the club or course. Old links to `/manager` lead there. There are fewer controls than before: a calendar is linked, synced or removed, and a person is an admin or can host. Categories are no longer made here. Those that are there still work.
- `event_hosts`: the second host is asked, unless the same person runs both. Its people can then edit the event and see who signed up. Who holds an event is decided in `models/hosts.py`, who may change it in `utils/auth.py`, and in the web app in `utils/session.ts`.
- The logo uses the same upload as posters (`useUpload`), and has a table of its own. TartanConnect no longer changes one that was uploaded.
- "Duplicate" opens the form with everything from the event, a week or more later.

## 7. Courses

- **Finals.** The exam schedule is a PDF that the university posts by March 1. A daily job reads it. A final is an event of the course, drawn like a class and named "Final exam", in your week once your section is. Its room is only for people who are signed in, as with classes. A canceled exam and one to take home are left out.
- **What it is about.** Units, description and prerequisites from CMU Courses, in the same "About" that a club has, with a link there.
- **When the schedule is there,** compare a page of it with the calendar. The reading was checked with the PDFs of 2022 to 2026, and the next one can look different.

**Replaces** nothing, and adds no new kind of thing.

## 8. Weekly email

Sunday evening, for who turned it on. Setup asks once, at its end. While `EMAIL_WEEK` is not on, nothing in the app mentions it.

1. The week, drawn: seven columns with your classes and events in their colors.
1. New from your clubs since last Sunday.
1. Up to three posters you might like, each with the true reason: "You're free, like Board Game Club".

A suggestion has to fit the free time of the person and have a place and a poster. Then it counts what it has in common with what they follow and went to, and how many are going. Nothing good enough means the part is left out, and an empty week sends no email. The same event is not suggested again for eight weeks.

The week is drawn as a table and not as a picture. Outlook hides pictures until someone asks for them. A picture of a schedule would need an address that works without signing in, and Gmail keeps a copy of what is there. The text of a table also turns dark with the rest, leads to its event, and can be read aloud. The posters are pictures, because they are public.

## 9. Setup ends with somewhere to go

When setup is finished, its panel says "Welcome to CMU Cal" and what the person has now, while their week fills in beside it. Below are up to three real events of their first two weeks on campus that fit their free time, each with its poster, one reason and "Go". It is the vision in one screen: a new student has somewhere to be.

**Replaces** the empty calendar that setup left behind. It uses the same choice as the weekly email, so nobody sees one thing here and another there. With nothing that fits, only the welcome is there. Whoever skips setup goes straight to the calendar.

**The choice** is in `api/app/models/suggestions.py`. It leaves out what costs money, is for members only, is a deadline or a registration, or has no place that we know. An event about religion or politics is only suggested to people who follow its host.

## 10. Posters for real walls

Any event can be printed: its poster on a full page, with a QR code that leads to the event. What hangs on a wall on campus then leads back to the calendar, where it can be right when the paper is not.

**Replaces** nothing on screen but a menu item next to "Copy link", for the host only.

## 13. Find a time

![Everyone's free time, and the best times](images/next-find-time.png) ![In the form, and what someone sees who gets the link](images/next-find-time-steps.png)

**What people get.** When2meet that already knows your classes. Someone hosts an event, and in place of a time chooses "Find a time": how long, between which days and hours, and whether it repeats. They get a link. Whoever opens it finds their classes filled in, drags over other times that don't work, and is done. The page shows when everyone is free, as ink: the more people, the deeper. The host chooses a time, and it is an event like any other, on the calendar of everyone who answered.

**Where it lives.** It is not a feature of its own but an event that has no time yet. "Pick a time" and "Find a time" are the two ways to fill in When. It is also in the menu under "Your week" and in the search, for who has a dinner in mind and no event.

**Replaces** when2meet, and the group chat about it.

**How**

- `plans`: a random token, title, place, description, length, days, hours, who made it, and the event once there is one. It becomes an event that is only for people with the link, with everyone who answered going.
- `plan_answers`: who, and only what they dragged, or tapped to say that they would skip a class. Classes and events are read from their schedule each time, so an answer stays right when a class changes. The engine is `free_times.py`, which hosts use already.
- From their own Google Calendar only the times count, not what is in them, and only if the person says so. The browser knows those events and the API does not, so they are saved as times that don't work.
- It can repeat like any event, without a day, because that comes with the time: `plans.repeats` has the pattern, and choosing a time fills in the weekday, or "the second Thursday" of a month. The days that are asked about are those that can be the first date. Everyone who answered then goes every time.
- When it repeats, someone is busy with what is at the same time on at least two of its dates, and only if they go to that every time. So one concert does not take all Thursdays, a class that starts in March does, and neither a break nor the week before classes makes everyone free. What they marked counts for the day they marked. From their Google Calendar only events that repeat are taken.
- What an event has besides (co-host, own poster, kind, sign-ups) can be added once there is a time.
- People with the link see names and when each is free, never what is in the way. They are told that before they answer.
- Blocks next to each other with as many people free are one block. The best times are those with everyone, then with the fewest missing, soonest first, never in the middle of the night.
- Someone without an account signs in and is asked right away. "Add your courses" opens beside the hours, on a phone over them, and then their classes are filled in. Setup waits until they come to their calendar. Without classes they drag everything themselves, and the page says so beside their name.
- Changes of the others show within seconds, without a reload. The page asks whether there is another version, and mostly gets an empty answer.
- Whoever made or answered one finds it again in the search, by its name or before typing anything. Their own are also in the form, below "Find a time". There is no list of them anywhere else, and once there is a time it is on the calendar.
- When days or hours are added, the page says who has not seen them yet.

## 14. Updates

![Three updates above today, one, and none](images/next-updates.png)

**What people get.** What changed for them since they last looked, above their day: something they go to moved or was canceled, a spot opened up, the time was chosen, a host wrote to them, someone asks them something. With nothing new the panel is as it always was.

**Not an inbox.** No bell, no number, no page, no history, no "mark all as read". It never says that a club posted something: that is for the weekly email.

**Rules**

- Only about oneself, and never about what someone did themselves.
- A row is the date, the host and what changed, as in the list of the day: the old time crossed out, the new one beside it. It opens the event on that date.
- Read is seen: what was on the screen stays through that day, and longer if the event is that day or the next. What asks for an answer stays until it has one, and is answered right there.
- What is over is gone. Several changes of one event are one row, and one that was taken back is none.
- On a phone it is above the day. In a week or month without a day beside it, as on a tablet, it is above that, two in a row.

**How**

- `updates` has one row for each person and change, written in the same transaction, whether email is on or not. It only has what they knew before, such as the old time. What is true now is read when it is shown (`api/app/models/update.py`), so a change that was taken back, a request that anyone answered and an event that is over are gone by themselves.
- A report of wrong details is an update for everyone who runs the event, with its text and without who sent it. One that says it is inappropriate or unsafe never is, because it can be about them. Site admins have the list of all reports, with names, and one update that says how many wait.
- When a club is deleted or a linked calendar is removed, everyone who goes to its events gets one update for all of them. With more than 5 events, nobody is told when a calendar is removed or a site admin deletes the club, because something else often takes its place. Nobody is told either when the next import brings the club back.
- When a source no longer has an event that was edited or takes sign-ups here, the event stays, and those who run it get one update, in the app only.
- Who hears of what is decided in `services/updates.py`. A row that nobody saw or got as an email still changes with its event. After that, the next change is another row.
- Email is one way to deliver it: the letter is written when it is sent, and not at all for what was seen in the app. Rows from before email was on are never sent.
- The app asks again when it is opened, or looked at again after ten minutes.
- The day is drawn once it is known what is above it, so nothing moves afterwards.

## Later: your semester as a poster

In the week of finals, the buildings of a semester, the hours in each, the clubs. **Everything it needs is kept already, so do not delete it:** the classes of past semesters with their dates, one schedule for each semester with its sections, answers to past events, and past events themselves (imports only delete what was still to come). Rooms of classes are kept from spring 2027 on.

## Waiting for people

- **Email**: the `sl-cal` Google Group is there and anyone can post to it. Someone who reaches Grouper adds `scottylabs-svc` to its Owners-Include, then ScottyLabs/governance#629 can be merged. Cloudflare sends the group an email to confirm, the change is applied once more, and sending works.
- **The CMU Maps team**: is it fine to read all rooms once a week, and can public directions end at the door of a building? Then our list of doors can go.
- **Devops**: how many emails a day we may send, and whether a weekly email people ask for is fine. The sending service is meant for transactional email.

## Left out on purpose

Payments and tickets. Chat, friends and lists of who is going. Statistics for hosts beyond how many. Feeds of recommended events in the app: the map and "Fits your schedule" do that without guessing. Apps for the phone.
