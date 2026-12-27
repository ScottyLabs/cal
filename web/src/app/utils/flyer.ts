import type { Draft } from "./draft";
import { choose, moveDays } from "./recurrence";
import { moveEndTime, moveStart, setAllDay } from "./when";

/** What the API reads on a flyer. Empty where the flyer does not say. */
export interface Flyer {
  title: string;
  date: string; // YYYY-MM-DD
  start_time: string; // HH:mm
  end_time: string;
  weekly: boolean;
  location: string;
  description: string;
}

/** The draft with what the flyer says. The rest stays as it was. */
export function fillIn(draft: Draft, flyer: Flyer): Partial<Draft> {
  const { date, start_time, end_time } = flyer;
  let when = moveStart(start_time ? setAllDay(draft.when, false) : draft.when, {
    ...(date && { startDate: date }),
    ...(start_time && { startTime: start_time }),
  });
  // Without an end, it is as long as it was.
  if (start_time && end_time) when = moveEndTime(when, end_time);
  const repeat = draft.repeat && moveDays(draft.repeat, draft.when.startDate, when.startDate);
  return {
    when,
    repeat: repeat && flyer.weekly ? choose(repeat, "weekly", when.startDate) : repeat,
    ...(flyer.title && { title: flyer.title }),
    ...(flyer.location && { location: flyer.location }),
    ...(flyer.description && { description: flyer.description }),
  };
}

/** What a host has to look for elsewhere: "a time or location". */
export const missingOn = ({ date, start_time, location }: Flyer) =>
  [!date && "date", !start_time && "time", !location && "location"].filter(Boolean).join(" or ");

const LONGEST_SIDE = 1600;

/** Small enough to send from a phone, and still sharp enough to read. */
export async function toJpeg(file: Blob): Promise<Blob> {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const context = canvas.getContext("2d")!;
  // A picture without a background would get a black one.
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const jpeg = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.85),
  );
  if (!jpeg) throw new Error("The canvas gave no picture");
  return jpeg;
}
