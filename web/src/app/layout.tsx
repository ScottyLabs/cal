import "~/styles/globals.css";
import "~/styles/frame.css";
import "~/styles/poster.css";

import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { preconnect } from "react-dom";
import ThemeProvider from "@components/ThemeProvider";
import PhoneProvider from "@components/frame/PhoneProvider";
import Shell from "@components/frame/Shell";
import { AuthProvider } from "~/context/AuthContext";
import PostHogPageViews from "@components/PostHogPageViews";
import { getSessionProfile } from "~/server/auth/current";
import { NONCE } from "~/server/policy";
import { archivo } from "./fonts/archivo";
import { LOGO_FILES } from "./utils/logo";
import { pageTitle } from "./utils/pageTitle";
import { previewOf } from "./utils/shared";

// Signed-in state comes from the session cookie, so nothing here may be prerendered at build time.
export const dynamic = "force-dynamic";

const description =
  "Classes, office hours, clubs and events at Carnegie Mellon, all in one calendar.";

/** Not a constant: that would have the address of where the app was built. */
export const generateMetadata = (): Metadata => ({
  ...previewOf({ title: "CMU Cal", about: description, picture: "/poster", alt: "CMU Cal" }),
  title: pageTitle("CMU Cal"),
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "48x48" }, "/logo.svg"],
    apple: "/apple-touch-icon.png",
  },
});

// --canvas in globals.css
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ececee" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0c0e" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The API links or creates the users row itself on the first authenticated call (AuthProvider asks for /me), so nothing is sent from here.
  const profile = await getSessionProfile();
  const asked = await headers();
  const nonce = asked.get(NONCE) ?? undefined;
  // Or a phone gets the page of a computer, shows nothing of it, and draws its own once the scripts are there.
  const isPhone = /iPhone|Android.+Mobile/.test(asked.get("user-agent") ?? "");
  // Logos are on nearly every page, and the way there is ready when the list of them comes.
  preconnect(LOGO_FILES);

  return (
    <AuthProvider initialUser={profile}>
      <html lang="en" className="h-full" suppressHydrationWarning>
        <body className={`${archivo.variable} font-sans antialiased h-full`}>
          <PostHogPageViews
            apiKey={process.env.PUBLIC_POSTHOG_KEY}
            apiHost={process.env.PUBLIC_POSTHOG_HOST}
          />
          <ThemeProvider nonce={nonce}>
            <PhoneProvider isPhone={isPhone}>
              <Shell>{children}</Shell>
            </PhoneProvider>
          </ThemeProvider>
        </body>
      </html>
    </AuthProvider>
  );
}
