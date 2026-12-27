type Limits = { longest: number; quality: number };

/** Sharp enough to read, and small enough to send from a phone. */
const TO_READ: Limits = { longest: 1600, quality: 0.85 };
const TO_SHOW: Limits = { longest: 1200, quality: 0.8 };

// Posters are 4:5. One that is close to that is cut to it, so that it has no edges around it.
const SHAPE = 4 / 5;
const CLOSE = 0.09;

export default async function toJpeg(file: Blob): Promise<Blob> {
  const picture = await createImageBitmap(file);
  return draw(picture, TO_READ, { width: picture.width, height: picture.height });
}

/** The picture as a poster, in a data URL. */
export async function toPoster(file: Blob): Promise<string> {
  const picture = await createImageBitmap(file);
  const { width, height } = picture;
  const isClose = Math.abs(width / height / SHAPE - 1) < CLOSE;
  const part = isClose
    ? { width: Math.min(width, height * SHAPE), height: Math.min(height, width / SHAPE) }
    : { width, height };
  const jpeg = await draw(picture, TO_SHOW, part);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(reader.result as string));
    reader.addEventListener("error", () => reject(reader.error!));
    reader.readAsDataURL(jpeg);
  });
}

/** The middle of the picture, as large as `part`. */
async function draw(
  picture: ImageBitmap,
  { longest, quality }: Limits,
  part: { width: number; height: number },
): Promise<Blob> {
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
  const jpeg = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", quality),
  );
  if (!jpeg) throw new Error("The canvas gave no picture");
  return jpeg;
}
