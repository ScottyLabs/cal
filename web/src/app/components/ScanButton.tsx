import { type ChangeEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { ApiError } from "../utils/api/api";
import toJpeg from "../utils/toJpeg";
import Button from "./ui/Button";

const PDF = "application/pdf";

type Props = {
  /** What the picture is of. */
  label: string;
  /** Reads the picture, and returns what to say about it. */
  scan: (file: Blob, isGone: () => boolean) => Promise<string>;
  /** What to say when the API refuses, by status. A null is for its own words. */
  reasons: Record<number, string | null>;
  otherwise: string;
  /** Whether it can also be a PDF, which is sent as it is. */
  withPdf?: boolean;
  children: ReactNode;
};

/** Takes a file to read something from. What it says shows under the button. */
export default function ScanButton({ label, scan, reasons, otherwise, withPdf, children }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [note, setNote] = useState<{ text: string; isProblem?: boolean }>();

  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  const read = async (file: File): Promise<typeof note> => {
    let jpeg: Blob;
    try {
      jpeg = withPdf && file.type === PDF ? file : await toJpeg(file);
    } catch (error) {
      console.error("Failed to open the picture", error);
      return { text: "Couldn't open this file. Try a JPEG or PNG.", isProblem: true };
    }
    try {
      return { text: await scan(jpeg, () => isGone.current) };
    } catch (error) {
      console.error("Failed to scan the picture", error);
      const { status = 0, answer } = error instanceof ApiError ? error : new ApiError();
      const reason = reasons[status] === null ? answer?.error : reasons[status];
      const limit = status === 429 ? "You've reached the limit of 20 scans a day." : undefined;
      return { text: reason ?? limit ?? otherwise, isProblem: true };
    }
  };

  const onChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // The same picture can be chosen again.
    e.target.value = "";
    if (!file) return;
    setNote(undefined);
    setIsScanning(true);
    setNote(await read(file));
    setIsScanning(false);
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={withPdf ? `image/*,${PDF}` : "image/*"}
        aria-label={label}
        className="hidden"
        onChange={(e) => void onChange(e)}
      />
      <Button
        variant="outline"
        className="whitespace-nowrap"
        disabled={isScanning}
        onClick={() => input.current?.click()}
      >
        {isScanning ? "Reading..." : children}
      </Button>
      <p
        role="status"
        className={`order-last empty:hidden ${note?.isProblem ? "text-now" : "text-muted"}`}
      >
        {note?.text}
      </p>
    </>
  );
}
