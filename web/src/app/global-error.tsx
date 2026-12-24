"use client";

import "~/styles/globals.css";

import ErrorPage from "./error";

// Replaces the whole layout, for errors in the frame itself.
export default function GlobalError(props: React.ComponentProps<typeof ErrorPage>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <ErrorPage {...props} />
      </body>
    </html>
  );
}
