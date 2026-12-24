# Design

How CMU Cal looks and behaves. What it is for is in [vision.md](vision.md).

## Principles

1. **The calendar is the hero.** Three lists on the left (Courses, Clubs, Events), your week with everything around it on the right. New things go in the left pane or on the card of an event, not over the calendar.
1. **Quiet.** Hierarchy comes from size and grey level. Thin dividers instead of boxes. Shadows only on things that float.
1. **Color means something.** A course or club has one color everywhere: its dot, its checkboxes, its events. Blue is the one main action. Red destroys something. Nothing else has color.
1. **Who matters as much as what and when.** An event always names its host, and the name leads to the host's page.
1. **Few words.** Sentence case, no exclamation marks, one or two words on a button.

## The calendar

- Solid is what you go to. Outlined is what is open to you. Office hours and tutoring are thin strips at the side of the day, because they are long and there are many.
- What is open depends on the list beside it: your clubs' events and your courses' help in Courses, your clubs' events in Clubs, everything in Events, and everything of one course or club on its page, where the rest of the week steps back.
- Pointing at a row highlights it on the calendar. Opening a row or a block opens the same card: what, who, when, where, whether you go, and its other times.
- Words: you **follow** a course or club, and you **go** to an event, this week or every week.

## Building blocks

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
- `Pane`, `DetailPane`, `ListSection`: a list beside the calendar, the page of one course or club, rows under a heading.
- `HostRow`, `FollowButton`, `EventRow`, `EventCard`: a course or club you follow, following one, one date of an event in a list, and everything about it.
- `useSessions(start, end)`: what is on in those days. `useCalendar()`: go to something, open it, point at it. `useLens()`: what the calendar shows while a page is open. The rules about one event are in `utils/session.ts`.
- `useOrgColors()`: the color of each course and club you follow.

## Type

Inter. Page title `text-xl font-medium`, item title `text-base font-medium`, body `text-sm`, secondary `text-[13px] text-muted`.

Check every change in light, in dark and at 390px wide, and with the keyboard.
