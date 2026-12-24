"use client";

import "~/styles/globals.css";

import ErrorPage from "./error";
import { archivo } from "./fonts/archivo";

// Replaces the whole layout, for errors in the frame itself.
export default function GlobalError(props: React.ComponentProps<typeof ErrorPage>) {
  return (
    <html lang="en">
      <body className={`${archivo.variable} font-sans antialiased`}>
        <ErrorPage {...props} />
      </body>
    </html>
  );
}
