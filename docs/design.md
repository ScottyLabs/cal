# Design

CMU Cal helps students find their people through events, clubs and classes. The calendar is how that works day to day.

## Principles

1. **The calendar is the hero.** A list on the left, your week on the right. New things go in the left pane or in a small popover, not over the calendar.
1. **Quiet.** Hierarchy comes from size and grey level. Thin dividers instead of boxes. Shadows only on things that float.
1. **Color means something.** A course or club has one color everywhere: its dot, its checkboxes, its events. Blue is the one main action. Red destroys something. Nothing else has color.
1. **Who matters as much as what and when.** An event always names its host, and the name leads to the host's page.
1. **Few words.** Sentence case, no exclamation marks, one or two words on a button.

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
- `useOrgColors()`: the color of each course and club in the schedule.

## Type

Inter. Page title `text-xl font-medium`, item title `text-base font-medium`, body `text-sm`, secondary `text-[13px] text-muted`.

Check every change in light, in dark and at 390px wide, and with the keyboard.
