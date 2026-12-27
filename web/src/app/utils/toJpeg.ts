import { groupBy } from "./helpers";

type Limits = { longest: number; quality: number };

/** Sharp enough to read, and small enough to send from a phone. */
const TO_READ: Limits = { longest: 1600, quality: 0.85 };
const TO_SHOW: Limits = { longest: 1200, quality: 0.8 };
/** A logo is at most 112px large, on a screen with three times as many. */
const LOGO: Limits = { longest: 400, quality: 0.9 };

// Posters are 4:5. One that is close to that is cut to it, so that it has no edges around it.
const SHAPE = 4 / 5;
const CLOSE = 0.09;

export default async function toJpeg(file: Blob, limits = TO_READ): Promise<Blob> {
  const picture = await createImageBitmap(file);
  const canvas = draw(picture, limits, { width: picture.width, height: picture.height });
  return encode(canvas, limits.quality);
}

export const toLogo = (file: Blob) => toJpeg(file, LOGO);

/** The picture as a poster, in a data URL that also names the color of its edge. */
export async function toPoster(file: Blob): Promise<string> {
  const picture = await createImageBitmap(file);
  const { width, height } = picture;
  const isClose = Math.abs(width / height / SHAPE - 1) < CLOSE;
  const part = isClose
    ? { width: Math.min(width, height * SHAPE), height: Math.min(height, width / SHAPE) }
    : { width, height };
  const canvas = draw(picture, TO_SHOW, part);
  const paper = edgeOf(canvas);
  const jpeg = await encode(canvas, TO_SHOW.quality);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () =>
      resolve((reader.result as string).replace(";", `;paper=${paper};`)),
    );
    reader.addEventListener("error", () => reject(reader.error!));
    reader.readAsDataURL(jpeg);
  });
}

/** The middle of the picture, as large as `part`. */
function draw(
  picture: ImageBitmap,
  { longest }: Limits,
  part: { width: number; height: number },
): HTMLCanvasElement {
  const scale = Math.min(1, longest / Math.max(part.width, part.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(part.width * scale);
  canvas.height = Math.round(part.height * scale);
  const context = canvas.getContext("2d")!;
  // A picture without a background would get a black one.
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const [left, top] = [(picture.width - part.width) / 2, (picture.height - part.height) / 2];
  context.drawImage(picture, left, top, part.width, part.height, 0, 0, canvas.width, canvas.height);
  picture.close();
  return canvas;
}

async function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const jpeg = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", quality),
  );
  if (!jpeg) throw new Error("The canvas gave no picture");
  return jpeg;
}

/** The color that most of its edge has, as "1b3a2f". An average of all would be one that is not in it. */
function edgeOf(canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height);
  const colorAt = (x: number, y: number) => {
    const at = (Math.floor(y) * width + Math.floor(x)) * 4;
    return [...data.subarray(at, at + 3)];
  };
  const colors = Array.from({ length: 100 }, (_, i) => i / 100).flatMap((part) => [
    colorAt(part * width, 2),
    colorAt(part * width, height - 3),
    colorAt(2, part * height),
    colorAt(width - 3, part * height),
  ]);
  // Colors that are nearly the same count as one.
  const groups = groupBy(colors, (color) => color.map((c) => c >> 5).join());
  const most = groups.sort((a, b) => b.length - a.length)[0]!;
  return [0, 1, 2]
    .map((i) => Math.round(most.reduce((sum, color) => sum + color[i]!, 0) / most.length))
    .map((c) => c.toString(16).padStart(2, "0"))
    .join("");
}
