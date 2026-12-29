# Scraper

Reads what others list about campus and makes our database say the same. In production the API looks every ten minutes what is due (`app/services/scraping.py`). Each source is read once a day, `campus` and `course-info` once a week.

| Source | What | From |
| -- | -- | -- |
| `tartanconnect` | Clubs, campus groups and their events | https://tartanconnect.cmu.edu: the list of groups and the public calendar feed |
| `logos` | Copies of the logos of those groups | The addresses on that list |
| `classes` | Courses and when their sections meet | The public Schedule of Classes |
| `class-days` | The first and last day of classes, minis and breaks of each semester | The calendars that the campuses post, see below |
| `supplemental-instruction`, `tutoring` | Weekly sessions | https://www.cmu.edu/student-success |
| `university` | Concerts, plays, home games, workshops, and the talks of the departments in `HOSTS` | https://events.cmu.edu |
| `libraries`, `school-of-art`, `computer-science` | Their events | The iCal feeds in `calendars.py` |
| `academic-dates` | Breaks, deadlines and finals | https://events.cmu.edu |
| `course-sites` | Links the websites of large courses, whose office hours the calendar sync then reads | `course_sites.py` |
| `final-exams` | When and where the final exam of each section is | The PDF at https://www.cmu.edu/hub/docs/final-exams.pdf |
| `course-info` | Units, descriptions and requirements of courses | The API of https://cmucourses.com |
| `campus` | Buildings, rooms and how far it is between them | https://cmumaps.com |

Run it from `api/`, with `SUPABASE_DB_URL` set:

```
uv run python -m scraper --status             # how each source is doing
uv run python -m scraper classes --dry-run    # what would change
uv run python -m scraper classes              # change it
```

## How it works

- `jobs.py` is the list of sources and runs them. Each has a `read`, which asks the site and never writes to the database, and a `save`, which never touches the site.
- `app/services/save_events.py` is the only code that writes events from elsewhere, linked calendars too. `sync()` compares what is listed with what is stored and writes only what differs. An event that changes keeps its row, and so who goes there.
- A run saves all of a source or nothing. When a page is missing, for another semester or not as expected, `read` raises, everything stays as it was, and it is tried again an hour later. Sentry gets the error, but for a site that is only away.
- Jobs run side by side. `fetch()` in `web.py` asks each site for one page at a time, with a second between them, and only one job saves at a time. A job may ask for 20 minutes.
- Every page is kept in `scrape_pages` as soon as it is there. A deploy can stop a run at any time: three minutes later its claim in `agent_runs` ends, and the next run reads the pages it has from there and asks for the rest.
- If no page of a source has changed, nothing is parsed or saved. Once a week, and after a change in this folder or in `app/services`, it is done anyway.
- `agent_runs` has what each run found and how long it took. `health.py` reports a source that gives less than half of what it gave before, or was not read for three times its interval.
- If many events are missing at once, the list is taken for incomplete and none are deleted.
- The feed of TartanConnect can be days old, and lacks some events that are still on. An event is deleted when two different feeds in a row lack it (`missing_since`).
- `robots.txt` of TartanConnect disallows `/mobile_ws/` and `/upload/`. The scraper does not read the first. Of the second it reads only the logos of the groups on the public list, which the owner of CMU Cal decided on 29 December 2026: they are public pictures of CMU clubs, which the browser of each visitor loaded from there before. `logos` copies those that are new or changed, says who asks, waits a second between two, and stops for the day at the first that is refused (anything but a 404). Do not work around a refusal. A logo that was not copied, is larger than 300 KB or is no JPEG, PNG or GIF is still loaded from there by the browser. One that a club uploads always wins.
- What two sources have is shown once (`rank.py`): that of https://events.cmu.edu before that of TartanConnect, and both before the iCal feeds. Who goes to the one that is left out goes to the other. One that a host edited or takes sign-ups for comes before all of them. So does what the same host has here by itself, and after that what is in the calendar that it linked, when both start at the same time and one title has all words of the other. A weekly event here takes the place of the single dates that TartanConnect has. When a site drops an event that another still lists, it goes on as that of the other (`also_at`).
- What one source calls canceled is canceled for all, and so is what a host cancels here. None of them brings it back until it has another time or title there, or the one that called it canceled has it as on again (`app/services/import_blocks.py`).
- Fees, holds, sales, deadlines and registrations are left out (`is_event()` in `text.py`), on TartanConnect also when they have begun, and what the university marks as only for staff or applicants.
- A lecture by day that is also listed from 6 PM on, such as 15-122 every Tuesday, probably only meets then for its exams. The page does not say so. That evening gets a kind of its own (`"evening"`): the course page mentions it, and it is in nobody's week by itself. In spring 2027 these are three lectures, of 15-122 and 15-251. Labs, rehearsals and film screenings in the evening are not called "Lec", and stay classes.
- An event whose source gives no end is stored with its start as the end, and shown without one. It counts as on for an hour (`over_at` in `models.py`, `overAt` in the web app).
- Where a source hides the place or has none, `app/services/place_in_text.py` looks for one in the title and the description. It is stored apart, in `place_in_text`, and the website marks it "From the description". It finds nothing when the text names two places or somebody's home.
- Where people sign up is in `source_signup_url`: as the source has it apart (events.cmu.edu), or from a sentence like "RSVP here: https://..." in the text (`app/services/signup_in_text.py`), for every source. It finds nothing when there are several links, or when only some people are asked. What a manager sets counts more (`signup_link` in `models.py`).
- What kind of event it is comes from the source. A club on TartanConnect has to have a tag of its own that agrees with some of what it ticks (`_NEEDS_TAG` in `tartanconnect.py`). From the words of an event only free food is read, and only in linked calendars.
- Descriptions lose the sentences with the link or the password of an online meeting (`clean()` in `text.py`).
- What a manager edited is left alone. When its source no longer has it, or no longer has an event that people sign up for here, it stays as an event of CMU Cal alone, and whoever runs it is told. When nobody does, it goes.
- What a source marks as canceled, by its status or in its title (`is_called_off()`), is canceled here whatever was made of it, and everyone who goes is told, however many events it is.
- One event, date, room or section that cannot be read does not stop the others. What we have of it stays, and Sentry hears of it. If it is more than 1 in 50, the source is taken for changed and nothing of it is saved (`read_each()` in `text.py`).
- A host of events.cmu.edu that is not in the feed at all any more has a new name there. Its events stay, and Sentry says so until `HOSTS` in `university.py` knows the new name.
- `campus` saves the places first. Then it asks for walks for ten minutes each week, first those we do not have and then the oldest, and saves them in portions: its `read` yields them. The doors that `web/src/app/utils/buildings.ts` lists are found the same way.
- `final-exams` reads the text of a PDF that people make by hand. It does nothing while the PDF only says when the schedule will be posted, or has a semester whose class days are not known. It refuses one of which it cannot read more than 1 in 50 lines, or cannot find the sections of more than 1 in 10. The sections of an exam are in the title of its event, see `schedule_sections.py`.

To add a source, write a file with `read` and `save` and add it to `JOBS`. One with an iCal feed only needs a line in `CALENDARS`. Look at its robots.txt first.

## Everything can be made again

Nobody edits imported data. What is wrong with it is fixed by a rule in a `read` or `save`, or in how it is shown, and never by a script that runs once or a migration that repairs rows. Code that changes is applied to everything by itself, at the next run of each source.

On 29 December 2026 an empty database was filled by nothing but these jobs and compared with production, row by row: clubs, groups, events, classes with their patterns and days off, courses, dates and places were the same. What an empty database would not have:

- **What is over.** Sites take it down, and the Schedule of Classes puts the next spring in the place of the last one. Classes of past semesters, courses that were only offered then and past events stay as they were read at the time.
- **Rooms of classes**, see below. They need the session of a person.
- **Walks and doors**, at first: a run asks for ten minutes, so all of them take some weeks. CMU Maps can name another door of a building the next time.
- **What people made here:** accounts, events, sign-ups, and what a manager changed on a page.

Typed in by hand are only the places to look at (`HOSTS`, `CALENDARS`, `SITES`), names that sites spell in several ways, outdoor places that CMU Maps does not have, and `TYPED_IN` in `semester.py`, which is empty. The drawing of campus in the web app is made by `scripts/draw-campus.ts`.

## When classes meet

`class-days` reads what each campus posts, and `calendars()` in `semester.py` has it for all who need it:

- **Pittsburgh** from the Academic Calendar of https://events.cmu.edu. That has a year only from July or August on, so until then the table "Class Meeting Days" on https://www.cmu.edu/hub/calendar/ counts, which is there a year or two before. Where they differ the calendar is right: in 2026 the Spring Carnival moved, and the table stayed as it was. Both must have as many class days.
- **Doha and Kigali** from the PDFs that their pages link to. Kigali posts the next year in June. A PDF also says how many Mondays, Tuesdays and so on each mini has, and one that does not add up is refused. Until there are dates, and for all other campuses, those of Pittsburgh count.
- **Heinz** has no classes on the last day of mini 1 and 3. That is a rule in `class_days.py`, not read. It was so in 2024 and in 2026, but not in 2022.

What cannot be right (a mini of three weeks, a semester that begins two weeks later than the year before) is refused, and what was known before stays. A semester that was read stays when it is no longer posted. Classes follow a changed date within a week.

Someone has to act only when Sentry says one of these:

- "Class days of Spring_28 in Kigali, Rwanda: ...": the dates and the totals in the PDF differ. Expect it for Kigali: it would have refused Spring 2024, 2025 and 2026. For Doha it was one semester in ten, Spring 2024. Look at the PDF, ask the campus if it is not clear, and write the semester into `TYPED_IN` in `semester.py`. It comes before what is read.
- "The class days are not known: ...": a campus has not posted what it had posted by then in other years, or posts it elsewhere. `classes` says so every day, for Pittsburgh half a year before.

Look once a year, in August, whether the calendar of Heinz College still has no classes on those two Fridays.

## Rooms

The Schedule of Classes does not list rooms, so they come from Stellic (https://academicaudit.andrew.cmu.edu), as in [CMU Courses](https://git.cmu.dev/ScottyLabs/courses/src/branch/main/sites/docs/src/courses-scraper/running.md). Stellic needs the session of a person, so this is the one source that does not run by itself. Only people who are signed in see the rooms.

1. Use your own session, never that of someone else. Sign in to Stellic, open the Network tab of the developer tools and reload. Click the request `getstudentprofile` and copy the whole value of its `Cookie` request header into `api/stellic-cookie.txt`. Git ignores that name. Whoever has the cookie is signed in as you: do not paste it in a chat or a command, and delete the file when you are done.
1. Check one course: `uv run python -m scraper.rooms --cookie-file stellic-cookie.txt --semester Spring_27 --course 15-122 --dry-run`
1. Run it without `--course` and `--dry-run`. It waits two seconds before each course, which makes it an hour and a half or more for a semester.

- It stops at the first refusal and says which course to go on with, like `--from 15-122`. After a 429, wait first.
- A class gets a room only if Stellic has its section with the same days and times, in one room.
- Of the answers it keeps section, days, times, building and room, and nothing about you.
- `classes` keeps the rooms, except that of a class that moved to other days or another time.
