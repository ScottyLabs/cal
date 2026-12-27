import type { ReactNode } from "react";
import { type Upload, useUpload } from "../hooks/useUpload";
import Button from "./ui/Button";

/** Takes a file to read something from. What it says shows under the button. */
export default function ScanButton({ children, ...upload }: Upload & { children: ReactNode }) {
  const { field, choose, isBusy, status } = useUpload(upload);
  return (
    <>
      {field}
      <Button variant="outline" className="whitespace-nowrap" disabled={isBusy} onClick={choose}>
        {isBusy ? "Uploading..." : children}
      </Button>
      {status}
    </>
  );
}
