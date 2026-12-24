/** The height of an hour. */
export const HOUR = 48;

/** From the top of the day, in pixels. */
export const down = (minutes: number) => (minutes / 60) * HOUR;
