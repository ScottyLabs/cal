# Design

The design language of CMU Cal is called **Timetable**. It comes from Swiss Style, the tradition of railway timetables, transit signs and printed concert posters: big numbers, a strict grid, flat ink, and nothing that does not tell you something. What the app is for is in [vision.md](vision.md).

![The Timetable design sheet: states, type, color, course drawings and posters](images/timetable.png)

**The schedule is the artwork.** A campus is thousands of things happening at a time and a place. We do not decorate that, we draw it well. When a screen looks plain, show the time better. Do not add an ornament.

This page is the source of truth for how the app looks and sounds. The rules that a machine can check are in the Tailwind config and in `web/src/__tests__/design.test.ts`, so breaking them fails CI. To change a rule, change it here and there in the same pull request.

## Principles

1. **Everything drawn is true.** A shape, a color or a line stands for a time, a place or a host. If it can be removed and nothing is lost, remove it.
1. **Your week is the lens.** Everything on campus is shown against your own week: what fits, what overlaps, what comes next. No other events site can do this.
1. **Classes and campus are equal.** A recitation, an office hour and a concert are drawn by the same rules and sit in the same day, in order of time.
1. **Numbers are the heroes.** People here say "15-122", "the 4th", "at 5". Set those big. Labels stay small.
1. **Calm frame, loud posters.** The app is black, gray and white. Color belongs to courses, clubs and events.
1. **Few words, and plain ones.** Say it the way a student would. See [Words](#words).

## States

The same four everywhere: the week, the day, a course page, the phone.

| Drawn as | Means |
| -- | -- |
| Filled | in your week, also in every list, where "Going" at its end takes it out again. For an event with sign-ups it says "Signed up" and opens the event, because a spot can be lost. Only on the wall of events, where a poster has its own colors, it is the word "Going" |
| Outlined | open to you |
| Bracket at the side of the day | drop in at any point, such as office hours. Label it with the course number and "OH". On the page of the course it is "OH", or "Help" when there is more, and in a narrow week only the number |
| Hatched | your free time. Clicking it lists everything that fits. Beside the list of events it has words in it, so there it is an outline of dashes |

- **Go** fills an outline in. That is the one moment that gets an animation of its own. When setup is finished, the whole week fills in the same way, once, in the order of its days, beside "Welcome to CMU Cal".
- Selected is the full color. What does not matter right now fades, it does not disappear.
- Whatever one tap takes off the calendar has a way back. A class or meeting that is skipped once stays, outlined, and a message says "Skipped Thu, Jan 28" with "Undo". What leaves it altogether has the "Undo" too.
- Red is now, a clash, what changed for someone, what went wrong, and what cannot be undone. Nothing else is. A clash also says so in words: "Overlaps 15-122 Lec 2". Of two things in your own week only the later one says it. So does a walk that there is no time for: "12 min walk to TEP, 10 min break". A walk with enough time is never red.

## Type

Archivo, one variable font. Figures always line up in columns (`tabular-nums`).

| Size | Class | For |
| -- | -- | -- |
| 11 | `text-11` | hours at the side of the calendar, tabs on a phone |
| 12 | `text-12` | notes in a block, counts |
| 13 | `text-13` | text on a computer |
| 14 | `text-14` | text on a phone, names in a list |
| 15 | `text-15`, `heading` | the heading of a part of a page or panel |
| 16 | `text-16` | fields on a phone only, because iOS zooms in below it |
| 17 | `text-17` | a course number in a list |
| 20 | `text-20` | a line that introduces a page |
| 24 | `title` | the title of a page, a panel or a dialog |
| 28, 40 | `text-28`, `text-40` | numbers that lead: a course, a date |

The titles of the front page, of a host, of Find a time and of a page that is not there, the text on a poster and the time on the campus map are as large as they fit. Nothing else is outside this list.

- **Weights:** 400 for text, 500 for controls, 600 for names, 700 for titles and numbers. Posters use 800.
- **Widths:** normal for text, `narrow` (88%) for titles and times, `num` or `condensed` (78%) for course numbers and dates, `compressed` (72%) for the largest numbers.
- Two sizes next to each other should be clearly different. Hierarchy comes from size and gray, not from boxes.

## Color

| Token | Light | Dark | For |
| -- | -- | -- | -- |
| canvas | `#ececee` | `#0b0c0e` | behind everything, the sidebar |
| sheet | `#ffffff` | `#15161a` | the calendar, lists, the side panel |
| ink | `#16171a` | `#f1f1f3` | text, the one main button |
| ink 2 | `#5b5d66` | `#a4a6b0` | secondary text |
| ink 3 | `#686a73` | `#8b8d98` | times, counts, hints |
| red | `#ba102c` | `#f6626d` | see [States](#states) |
| red on the color of a host | `#a60e28` | `#ffa4aa` | the same in a filled row |

Courses and clubs take one of eight colors and keep it everywhere: `#0077ba` `#007f82` `#e0a100` `#00803d` `#4b5fa8` `#d42a39` `#719f94` `#941120`. Someone who follows a new one gets its own color, unless another in their week looks like it: blue and indigo, the three greens, and the two reds. Then it gets one that looks different, red last. Nobody loses a color that they know. In your week it is 22% color on the sheet (38% in dark) with dark text of the same hue. Selected, it is the full color with white text, or ink on `#e0a100` and `#719f94`.

Text has a contrast of at least 4.5 to 1, also in the color of a course. Only what is over or out of focus fades below that. Color is never the only sign of anything.

## Hosts

- **A course is its number**, in condensed type and its own color. It never gets an icon or a tile.
- **A club is its logo.** Without one, its first letter on its color.
- **A course drawn large is its week**: every section, Monday to Friday, yours solid and the rest light. Use it on the course pages, never as a small icon. Where it is one week, it is that week as it is: another section for this week is solid, and the usual one is an outline.

Every course and club has a home, with its name as large as it goes. That page answers "can I be part of this?" at a glance, so it says what fits.

- **A club begins with its next events**, as posters. With one or two of them, as most clubs have, each is large, and beside it is all that someone needs to come: the day and time, how often, where, whether they are free, "Go", and the next dates. On a phone the place and what follows are below it. With more, the posters are small. Under each: "You're free" or what it overlaps, how often and where. The next one has its "Go" there too. Below them is the week of the next event, with your own in gray behind it, only with the hours that are used, and only when it holds three things or one is in the way of something of yours. Beside them is what the club is, its tags last. Its panel has the same order.
- **A club with nothing planned begins with who it is**, which is most of them: what it says of itself, large, how to join and its website. Then that nothing is planned, in a sentence, and what it did before. Beside it are up to three clubs that are like it. One that says nothing of itself says so.
- **A course begins with its week**, because there the week is the answer: "11 of 14 fit your schedule". Office hours come before finals. An evening that a lecture is also listed for, probably for its exams, is a gray line under its times. Its events are posters below. After them, apart, is what clubs and students hold with its number in the title, each with who holds it.

Its own people run it on the same page. Under each poster they see how many are going, after the last one is an empty poster for the next event, and **Manage** opens beside it.

An event is the same in the panel and on its page, and in the same order for everyone: its poster with title and host, when, where with the way there, who comes and whether it fits, one row of things to do, the map, what it is about, its other dates, what else its host holds, and last where it comes from. Its own people also have its earlier dates below the others, with how many came. Under the time is what is new about it: that it moved, what the host wrote to the guests, for them and the hosts, and once it is over that it has ended, and "You were there" to who was checked in. One that was canceled has the same place and order: its poster, faded, with the title crossed out, then its host and the day, crossed out too, and that it was canceled below that. The row has one main button, which is what the person needs at that moment: "Go", or for who holds it first "Copy link", and "Check-in" while people arrive. After it are "Edit" for who can, and a menu with everything else. Who holds it has the guests right under the row. The number follows the evening too: how many signed up, then how many of them are here, and in the end how many came. A row of a guest is the same all along, with the email under the name. With questions, what each person answered is under their name, and above the names is each question with how many chose what: "Dietary needs? Vegetarian 4, Vegan 1, None 12". The names only repeat a question when two of them have a choice in common, or both take any answer. A year after the date there are only the numbers. While people arrive, level with each name is "Check in", which becomes a check mark with the time. An invite to co-host takes the place of "Go" until it is answered. Signing up is one click, or with questions a dialog that asks them and says who sees the answers. After that "Edit answers" is under the row until sign-ups close. Someone who is not signed in has "Add to Google Calendar" under "Sign in to attend", outlined, because not everyone who comes has a CMU account.

Hosting an event looks like the event it will be: the poster with the name and host beside it, then one line each for when, where, who, how often and what about, with the same icons. A line says how it is and opens in place, one at a time. What is wrong opens by itself, and nothing is lost when a line closes. The line about what it is also has the four kinds that Events can be narrowed to, none of them on. With "Sign up here", the line about who can come also has up to three questions for the guests. Each is a field with another one under it for its choices, and then one pair of words: without choices "Optional" or "Required", and with them "One answer" or "Several answers". The button that publishes stays in sight, under a sentence about who sees it.

## Posters

A host can upload a poster. It is shown whole at any shape, on flat ink in the color of its own edge, with the title and time below it. An event without one gets a poster made from its own day and time, in one of eight pairs of flat ink. There are four kinds: the week with its hours marked, a clock showing when and how long, the date, and the sky at that hour. The title is at the top, the date and time at the bottom, the host in the corner. All of the drawing shows at every size, clear of the title and the corner. It stays the same when the event, or one date of it, gets another name.

**Every link is a poster too**, in the shape that chats show, about a quarter as wide as it is drawn: an event its own, a course its number over its week, a club its logo on its color with what is next, a time to find its title and days, and everything else the front page. They are in `preview/LinkPosters.tsx` and drawn by `server/linkPicture.tsx`. One of a link that only some people have is not kept on the way.

Your own week can be a poster too (`/week`), to save and share: your name, which week it is, each class with its time and room, the courses in full, and along the lower edge the buildings you are in, each as wide as the hours you spend there. Each course and club has the color it has in the app, a little lighter or darker where that would be lost on the paper. There are five papers, and text has its 4.5 to 1 on all of them. Where there is little room, the place goes first and then the time, never the place alone. Without anything on it there is no poster. It is the week that the calendar shows, or when nothing of theirs is on then, as before a semester, the next one with classes, with arrows to others. A week starts on Sunday, also here. Only the email of Sunday evening is about the seven days from Monday. How much it says is up to you. Events of a personal Google Calendar are never on it, nor another section that you go to only this week.

And your day (`/focus`), for a screen beside your work. What you go to stands on the horizon as its building, as wide as it is long. The sun is over the time it is, as high as it is over Pittsburgh at that moment. At night it is the moon in its phase, and each star is an event that is still on. Every day of the week has its own inks. It is quiet until ten minutes before you have to be somewhere. Then the color of that course or club opens from its building and fills the screen. The buildings are in `skyline/buildings.ts`: the ones people know from outside have a drawing of their own.

And so can campus (`/screen`), for a television in a hallway: what is on now and next, and a map with those buildings lit. **Full screen** on the map of Events opens it. Its sizes are shares of its width, to be read from across the room, and on a television that hangs upright the list is below the map.

And so does the door of an event (`/events/ID/door`), on a laptop or a phone of its host while people arrive. It is the counterpart to the poster and has its inks. Guests scan the code with their own phone. It is dark on white on any paper, because some phones don't find it otherwise. The number is how many are here, the bar below it is everyone who signed up, and whoever just came is greeted for a few seconds, with their first name and one letter. The phone of that guest answers in the same inks, with a large check mark, their name and the time, so that a host sees it from a step away.

Campus at any hour is the second view of Events (`/events?view=map`). The time is the largest thing on it, with the day under it, and dragging along the day, drawn as bars, lights up buildings as things start and lets them go dark as they end. The light is that of the hour: shadows lie where the sun over Pittsburgh puts them, and when it has set the map is on navy in light mode too, so that events are the lights. The eight buildings with the most on that day have an ink of their own (`INKS` in `utils/orgColors.ts`), any other that is lit is black. The list beside the map is headed by how many events are on, and has their codes in the same inks. Each row says who holds it, without a logo, because the code of the building is there already. Below 1000px it is under the map.

An event that has no time yet has its days drawn as ink: the more people are free, the deeper, and only the times with everyone are solid. The best times are a list to look at, where only what is missing is said, and one button chooses. It is the navy of the map. What someone marks as busy is gray, darker than the classes that were there already.

## Layout

- **Computer:** sidebar, main sheet, side panel. The sheets touch, with a thin line between them. Opening something fills the side panel, and the calendar stays in view. In a tall window its hours are higher, from 48px to 72px, so that 8 AM to 11 PM fill it.
- **The sidebar** has the four places, then your courses and clubs, which scroll, then who you are. Those that you manage come first and say so. Nothing in it is a number that does not help to choose.
- **Another semester** takes the calendar with it, to its first week. A phone says which one it is under the date, because only a computer has it in the sidebar. A reload stays in it. "Today" is always in the semester of today.
- **One menu** has all that is about the person: under their name at the foot of the sidebar, and at the top right on a phone. Its groups are the semesters, your week, what you manage, settings, and leaving. What belongs to a page is on that page and not in the menu.
- **What fills the screen is opened from what it enlarges**: Focus from the bar of the calendar, on a phone from today, the screen for a hallway from the map, and the one at the door from the row of its event.
- **Beside all events is your own day**: only what you go to, and how many events fit between. It is the day at the top of the list, and follows as you scroll. Without classes or a Google Calendar it asks for them, because then nobody knows when you are free. Then nothing in the app says "You're free" (`useWhenFree`), and Focus asks too. It is not said either until the events of a connected Google Calendar are there, or when they cannot be had, which one message says. What is "Free" in Google is outlined in the week and takes no time, and what someone declined there is not shown. Signed out there is no such panel: the wall has the room, under one line about what signing in adds.
- Filters that answer two questions, whose and what kind, stand 30px apart. One of each can be on, and pressing it again turns it off. Where there are more than fit, the edge cuts one, so that it shows.
- **Tablet, below 1100px:** the page gets all the room beside the sidebar. What is opened lies over it, and a day is a list like on a phone. The poster of an event is a band above the rest, on its own paper from edge to edge, as on a phone.
- **Phone:** one day as a list in order of time, with the week above it. Where the name of the day leaves no room for its date, the date is gone, not cut. Tabs at the bottom. Opening something covers the screen.
- **Times are those of campus**, for everyone. A class at 9 AM is at 9 AM also for someone who is home over break, and today is the day it is in Pittsburgh. Someone whose own clock is another one reads "Pittsburgh time" once beside a list, and "EST" in the corner of the week and after the time of an event. In Doha and Kigali it is their clock. To someone whose classes are all on another campus, nothing says that they are free for what is in Pittsburgh, and Events begins with "These events are in Pittsburgh."
- **Updates** are above the day on the calendar, and only when there are some: what changed for the person. A request comes first. There are three at most, then "2 more". A week or month without a day beside it has the word "Updates" in its bar, which opens the day with them. Each stays through the day that they saw it, and when it is about that day or the next, until that is over. A row is like one of the day, in the same columns, with its date in place of the time. Then the host, the title and what changed, the old time crossed out and the new one beside it. "Moved" and "Canceled" are red. A request has its two answers right there. Site admins have one more row while feedback waits, which leads to the list. There is no bell, no number and no list of old ones.
- A course that still needs a section is named above the day, in one gray line, until it has one: "Choose your section for 21-127".
- What the university says about a day, such as a break or a deadline, is plain text under its date. A thin line shows how long a break goes on. It is not an event: no color, no box, nothing to go to. On the list of events only days without classes have it, because clubs may not meet then. A series that runs over them says so, with "Skip" beside it.
- What is on its way has quiet gray shapes where it will be, and only when that takes a moment. Nothing moves once it is drawn: what comes below something that is not there yet waits for it.
- **A day is its number, then its weekday**: beside it where there is room, under it where there is not. "22 Fri", never "Fri 22". In a list of dates it stands in the column of the time, with the month under it when that is another one, and once for several rows of one day.
- **A row is the same in every list**: the time, date or building in a column of 50px, the mark, the title, its lines, and at the end the one thing to do with it. Rows in order of time fill when pointed at. Others are divided by thin lines.
- **What a list says about an event has one order everywhere**: what the person has to do with it ("Going"), where it is, one more thing, and who holds it, because people choose by where and when, and the logo says who. The one more thing is the first of these that there is: "sign-ups closed", "full" or "3 spots left" (5 or fewer, or a fifth of them), "34 going" (from 10 people on, because fewer make campus look empty), and on the wall "every week". Full and few spots stand out by their weight. Last, in red, what it overlaps. Where and who are a line each (`event/WhereAndWho`): "WEH 5202, 34 going", then "KGB". Of a course, what it is comes before the place: "Section A". Without room the start of a line is cut and its end never, so a line stays one line on any phone. What is not known leaves no gap. How many go comes after the list and makes no new line in it. It is only ever a number, and never the order of the list.
- **A place in a list is short**: "WEH 5202", "Wiegand Gymnasium, CUC", "Hunt Library" (`whereShort`). The page of the event has all of it.
- **The hours of a day are in the column at its left**, the start above and the end smaller and paler below it, as in a timetable, and not again in the text. Every row has them, also at the same time as the one above: a missing time looks like a mistake.
- A panel scrolls, and its main action can stay in sight below, under a thin line.
- Controls are 32px high, 40px on a phone. The main action of a panel is 42px. "Go" is a pill in every list, and nothing else is one.
- A link by itself is gray, and black when pointed at. Only one inside a sentence is underlined.
- One of a few ways to see something is a word, and the chosen one is bold. A value in a form is a gray box, and the chosen one is black.
- Yes and no to a request are an outlined button and a word, because there can be several and none is the main action. In the event itself "Accept" is.
- Whether something is for one date or all later ones is chosen first and saved with a button.
- Shadows only on things that float: search, menus, messages.
- Corners: 4px on blocks and posters (`rounded`), 7px on controls (`rounded-control`), 10px on sheets, menus and dialogs (`rounded-sheet`). "Go" is a pill and a logo is a rounded square. There are no others.
- On a phone, anything to tap has 40px of room. A word gets it with `tap`, and a class of 50 minutes in the week of a course is that high. At 320px everything that someone needs is still there.
- Things travel. A poster moves from the wall to its page, and the small week of a course grows into the large one. Nothing moves only to look alive. 0.15 to 0.5 seconds, and none of it with reduced motion.

## Words

Write what the person can see or do, in the words they already use. If a line sounds clever, or like a translation, rewrite it. If the screen is clear without it, delete it.

| Say | Not |
| -- | -- |
| Couldn't save your change. Try again. | Could not save that |
| No upcoming events | Nothing is coming up |
| You're free | You are free then |
| Fits your schedule | Fits your week |
| Add a location | Add a place |
| Location TBA | Place not listed yet |
| Manage club | You run this |
| View event page | Open the event page |
| Anyone going will see it as canceled. | It will be removed from everyone's calendar. |
| This event was canceled. It was scheduled for Friday, February 5. | Canceled. It would have been on Friday, February 5. |
| Sign in to attend | Sign in to go, Sign in to sign up |
| Upcoming events | Coming up |
| Choose this section, All sections | Set as my section, Every section |
| 12 going, 3 for the first time | 3 first-timers |
| Couldn't load results. | Search isn't working right now. |
| Add co-host, invited you to co-host | Add another host, asks you to host this together |
| 3 responses, Remove my response | 3 answers, Remove my answer |
| Every week on the day you choose | Weekly, day to be determined |
| Thursdays, 4 - 5 PM, for a time that is every week | Thu, Jan 14, 4 - 5 PM |
| 1 hour 15 min | 1.25 hours |
| Probably GHC 4401 | GHC 4401 (from the description) |
| Fridays, 8 PM, from Jan 15 | Friday, 8 PM, for a club that meets every week from then on |
| Duplicate | Use again |
| 12 people will see this in CMU Cal. | 12 people will be notified, while there is no email. Tells 12 people |
| Nobody manages this club on CMU Cal yet | This club is unclaimed |
| You're receiving this because you host this event. | You get this because you host this event. |

- Sentence case. Contractions. No exclamation marks, no jokes in errors.
- A button is a verb, or a verb and a noun: "Add event", "Send request". The dialog it opens has the same words.
- What a line says has to be what happens: look at the code.
- An error says what failed and what to do, once, and the way back stays. Beside a "Try again" button it does not say that too. An empty list says what is empty, then how to fill it.
- One word for one thing: course, club, event, follow, go, sign up, host, co-host, schedule, location, poster. Choose a section. Delete an event, a category or a page, and remove a person or a linked calendar. Browse clubs. "Org", "category id" and other names from the code never show.
- Never explain the design. "The shading shows when they're busy" is fine once, "this makes it easy to" is not.

## Never

- Gradients, glows, glass, or blurred shapes.
- A colored bar at the side of a box, or a box inside a box.
- Icon tiles, emoji, or an icon where a word or a number is clearer.
- Generic illustrations. If there is nothing to show, say so in one line.
- A label over everything, or text that repeats what the screen already shows.

## Check before you ship

1. Light, dark, 390px wide, and only the keyboard.
1. A real busy week, a course with 20 sections, a title of 70 letters, and an empty day.
1. Cover the logo. Could this be any other calendar? If yes, it is not done.

## Building blocks

Colors, sizes and corners are Tailwind classes. The config replaces the defaults of Tailwind, so `bg-blue-500` or `text-xl` do nothing. Colors know about dark mode and need no `dark:` variant. Their values are in `web/src/styles/globals.css`.

| Class | For |
| -- | -- |
| `bg-canvas`, `bg-surface`, `bg-raised` | behind everything, a sheet, a menu |
| `bg-fill`, `bg-fill-strong` | a field or a quiet button, then pointed at or chosen |
| `border-line`, `border-line-strong` | thin lines |
| `text-ink`, `text-muted`, `text-faint`, `text-now` | text, second line, hints, red |
| `host-tint`, `host-full`, `host-number` | in the color of a course or club, set with `hostStyle(color)` |
| `shadow-float`, `shadow-outline` | what floats, the outline of a button |

- `ui/Button`: `primary` for the one main action, `outline` or `neutral` for the others, `quiet` in a bar, `chip` for a value in a form, `host` when it is on. `buttonClass()` makes a link look the same. `ui/links`: `quietLink` by itself, `textLink` in a sentence, `nameLink` for a name in black.
- `ui/WordInput`: a day or a time in words, which is the field of the browser while it is changed. `event/DraftLine`: a line that opens in place, with a `Setting` for each thing in it.
- `GoButton`: going to an event. `FollowButton`: following a host. `YesOrNo`: the answer to a request. `event/WhichDates`: one date or all later ones.
- `HostEventButton`: "Host an event" in the bar of the calendar and of the events. It is black, unless something with a main action is open beside it.
- `UserMenu`: the one menu, from `MenuGroup` and `MenuItem` of `ui/Menu`. The `note` of an item says how it is now.
- `ui/Row`: one thing in a list, and `Rows` for a list with lines (`isFlush`). `calendar/SessionRow` is a row of something at a time: filled, on the calendar when pointed at, with "Go". `calendar/DayRow` is that with its time, for a day, and `calendar/DayList` a whole one: everything on campus, or with `isOwn` only what the person goes to.
- `calendar/DayNumber`: `DayNumber` alone, `DayOfWeek` with its weekday, `DateMark` for the `when` of a row.
- `ui/Field`, `ui/Menu`, `ui/Switch`, `Modal`, `FormModal`: forms, menus and dialogs. On a phone a dialog comes up from the bottom.
- `ui/States`: `Empty`, `LoadError`, `Skeleton`. `useToast()` is only for what the screen does not already show, such as an undo.
- `ui/Part`: a part of a panel or page under its heading, with `ui/More` for the rest of a long list. `ui/Fact`: when, where or who, with its icon, and without one whether it fits. `ui/OneOf`: one of a few, as words.
- `ui/PanelBody`: what a panel holds, with a `PanelFooter` that stays in sight.
- `place/CampusMap`: buildings in gray on a quiet ground of streets, lawns and paths, so that only what is lit has a color. The colors of the ground are in `campus.css` and nowhere else. The shadows are drawn like the buildings, flat and with hard edges, and the small map of one place has none. The ground is drawn by `scripts/draw-campus.ts` from OpenStreetMap, which a large map has to name.
- `event/Poster`, `courses/CourseWeek`, `host/HostWeek`, `place/CampusMap`, `plan/FreeHours`: the five things we draw. A building on the map is lit in the color of what is in it.
- `host/HostPosters`: what a course or club holds next, as posters, with the empty one for its people.
- `list/ListPage`: the title, search and filters of a list. `list/Filters` is one group of filters, and `FilterRow` holds several. `frame/Panel`: what is open beside the calendar.
- `manage/ManagePanel`: what the people of a course or club can change, beside its page.
- `frame/WholeScreen`: a page that is a screen of its own, which stays on, with "Full screen" and "Close". `ui/QrCode`: a code, in the color of its text.
- `utils/clock.ts`: the clock of campus. `campusNow()` and `onCampus(instant)` instead of `new Date()`, `useNow()` and `useToday()` for what is on the screen for long, and `ui/CampusTime` beside a list.
- `OpenLink` and `useOpen()`: opens a course, club or event beside what the person is doing.
- `useData(key, load)`: what the API says, once for the whole app and all tabs. After a change, `changed("host/")` asks again for what begins with that key. With `every` it asks again and again while someone looks, such as every few seconds while people arrive.
- `propose(prefix, how, save)`: a change that shows at once, before it is saved, over every answer that comes meanwhile. When saving fails only that change is gone. `how` gives the same when it is done twice.
- `useUnsavedGuard(isUnsaved, ...)`: asks before something written is lost, by a link, Back, or closing it. `point(session)` highlights it on the calendar.
- `utils/search.ts`: the one search. Courses, clubs, events and the search at the top make what they have `toFindable()`, and it decides what matches and what comes first. Its test has the examples. In the search at the top a number finds courses first, and words find events and clubs before courses that only have them in their title. `utils/dateIn.ts` reads a day that is typed, and `search/useAppOptions` has what the app itself can do, by the names people use: whatever is new in the menu goes there too.
- `useSessions(start, end)`, `useCalendar()`: what is on, and going to it. The rules about one event are in `utils/session.ts`.
