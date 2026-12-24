# Design

The design language of CMU Cal is called **Timetable**. It comes from Swiss Style, the tradition of railway timetables, transit signs and printed concert posters: big numbers, a strict grid, flat ink, and nothing that does not tell you something. What the app is for is in [vision.md](vision.md).

![The Timetable design sheet: states, type, color, course drawings and posters](images/timetable.png)

**The schedule is the artwork.** A campus is thousands of things happening at a time and a place. We do not decorate that, we draw it well. When a screen looks plain, show the time better. Do not add an ornament.

The live app still has the previous design. New screens follow this page, and [Building blocks](#building-blocks) is what is in the code until they replace it.

## Principles

1. **Everything drawn is true.** A shape, a color or a line stands for a time, a place or a host. If it can be removed and nothing is lost, remove it.
1. **Your week is the lens.** Everything on campus is shown against your own week: what fits, what overlaps, what comes next. No other events site can do this.
1. **Classes and campus are equal.** A recitation, an office hour and a concert are drawn by the same rules and sit in the same day, in order of time.
1. **Numbers are the heroes.** People here say "15-122", "the 4th", "at 5". Set those big. Labels stay small.
1. **Calm frame, loud posters.** The app is black, gray and white. Color belongs to courses, clubs and events.
1. **Few words.** Sentence case, no exclamation marks, one or two words on a button.

## States

The same four everywhere: the week, the day, a course page, the phone.

| Drawn as | Means |
| -- | -- |
| Filled | in your week |
| Outlined | open to you |
| Bracket at the side of the day | drop in at any point, such as office hours. Label it with the course number and "OH" |
| Hatched | your free time. Clicking it lists everything that fits |

- **Go** fills an outline in. That is the one moment that gets an animation of its own.
- Selected is the full color. What does not matter right now fades, it does not disappear.
- Red is now, and a clash. A clash also says so in words: "Overlaps 15-122 Lec 2".

## Type

Archivo, one variable font, used at three widths. Figures always line up in columns (`tabular-nums`).

| Role | Width | Weight | Size |
| -- | -- | -- | -- |
| Course numbers, dates, departments | 76 to 80% | 700 | 15 to 44px |
| Titles | 88% | 700 | 24px, 40px on an event page |
| Text | 100% | 400, names 600 | 13px, 14px on phones |

Two sizes next to each other should be clearly different. Hierarchy comes from size and gray, not from boxes.

## Color

| Token | Light | Dark | For |
| -- | -- | -- | -- |
| canvas | `#ececee` | `#0b0c0e` | behind everything, the sidebar |
| sheet | `#ffffff` | `#15161a` | the calendar, lists, the side panel |
| ink | `#16171a` | `#f1f1f3` | text, the one main button |
| ink 2 | `#5b5d66` | `#a4a6b0` | secondary text |
| ink 3 | `#686a73` | `#8b8d98` | times, counts, hints |
| red | `#c41230` | `#ef3a47` | now, a clash |

Courses and clubs take one of eight colors and keep it everywhere: `#0077ba` `#007f82` `#e0a100` `#00803d` `#4b5fa8` `#d42a39` `#719f94` `#941120`. In your week it is 22% color on the sheet (38% in dark) with dark text of the same hue. Selected, it is the full color with white text, or ink on `#e0a100` and `#719f94`.

Text has a contrast of at least 4.5 to 1. Color is never the only sign of anything.

## Hosts

- **A course is its number**, in condensed type and its own color. It never gets an icon or a tile.
- **A club is its logo.** Without one, its first letter on its color.
- **A course drawn large is its week**: every section, Monday to Friday, yours solid and the rest light. Use it on the course pages, never as a small icon.

Every course and club has a home, and it is the same page for both: the name as large as it goes, everything it holds in one week, and your own week in gray behind it. That page answers "can I be part of this?" at a glance, so it says what fits: "11 of 14 fit your week".

## Posters

An event without a picture gets a poster made from its own day and time, in one of eight pairs of flat ink. There are four kinds: the week with its hours marked, a clock showing when and how long, the date, and the sky at that hour. The title is at the top, the date and time at the bottom, the host in the corner. A picture from the host replaces it.

Your own week can be a poster too, to save and share. It has the same flat ink, and names can be turned off.

## Layout

- **Computer:** sidebar, main sheet, side panel. The sheets touch, with a thin line between them. Opening something fills the side panel, and the calendar stays in view.
- **Phone:** one day as a list in order of time, with the week above it. Tabs at the bottom. Opening something covers the screen.
- Lists are divided by thin lines. Shadows only on things that float: search, menus, messages.
- Corners: 4px on blocks, 7px on controls, 10px on sheets.
- Things travel. A poster moves from the wall to its page, and the small week of a course grows into the large one. Nothing moves only to look alive. 0.15 to 0.5 seconds, and none of it with reduced motion.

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

In the code today, from the previous design (Inter, blue for the main action).

Colors are Tailwind classes that already know about dark mode, so they need no `dark:` variant. Values are in `web/src/styles/globals.css`.

| Class | For |
| -- | -- |
| `bg-surface` | the page |
| `bg-raised` + `shadow-float` | dialogs, menus, popovers |
| `bg-fill`, `bg-fill-strong` | neutral buttons and search boxes, then hover |
| `border-line` | dividers and outlines |
| `text-ink`, `text-muted` | text, secondary text |
| `bg-accent` | the one main action |
| `text-accent-text` | links in running text |
| `bg-danger`, `text-danger-text` | destructive actions, errors |

- `ui/Button`: `primary` for the one main action, `neutral` for the rest, `outline` in toolbars, `quiet` for icons. `buttonClass()` styles a link the same way.
- `ui/Field`: a label with its hint and error. `inputClass` for the control, `SearchInput` for search.
- `ui/Menu`, `Modal`: menus and dialogs. On phones a dialog is a sheet from the bottom.
- `ui/States`: `Empty`, `LoadError`, `Skeleton`.
- `useToast()`: for what the screen does not already show, such as an undo. Errors in a form go next to the field.
- `list/*`: the lists of courses, clubs and events. `ListPage` has the title, the search and `Filters`, `ListSection` rows under a heading, and `LongList` columns that grow as one scrolls.
- `FollowButton`, `GoButton`, `host/DateRow`: following a course or club, going to one date, and one date in a list of a course or club.
- `useSessions(start, end)`: what is on in those days. `useCalendar()`: go to something, open it, point at it. `useLens()`: what the calendar shows while a page is open. The rules about one event are in `utils/session.ts`.
- `useOrgColors()`: the color of each course and club you follow.
