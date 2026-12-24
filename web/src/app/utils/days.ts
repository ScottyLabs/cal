/** Days as the person looking sees them, written YYYY-MM-DD. */
export const dayKey = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");

export const fromKey = (key: string) => new Date(`${key}T00:00`);

export const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

export const startOfWeek = (date: Date) => addDays(date, -date.getDay());

export const daysFrom = (start: Date, count: number) =>
  Array.from({ length: count }, (_, i) => addDays(start, i));

/** The six weeks a month view shows. */
export const monthStart = (date: Date) =>
  startOfWeek(new Date(date.getFullYear(), date.getMonth(), 1));
