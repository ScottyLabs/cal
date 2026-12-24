import "~/styles/globals.css";
import "~/styles/frame.css";
import "~/styles/poster.css";
import localFont from "next/font/local";

import type { Metadata, Viewport } from "next";
import ThemeProvider from "@components/ThemeProvider";
import FirstSchedule from "@components/FirstSchedule";
import Frame from "@components/frame/Frame";
import SignedOutNav from "@components/SignedOutNav";
import Welcome from "@components/Welcome";
import { AuthProvider, SignedIn, SignedOut } from "~/context/AuthContext";
import { GcalEventsProvider } from "../context/GCalEventsContext";
import { EventStateProvider } from "~/context/EventStateContext";
import { ToastProvider } from "~/context/ToastContext";
import { CalendarProvider } from "~/context/CalendarContext";
import { ScheduleProvider } from "~/context/ScheduleContext";
import ModalRender from "@components/ModalRender";
import PostHogPageViews from "@components/PostHogPageViews";
import { getSessionProfile } from "~/server/auth/current";

// next/font/google downloads at build time, which fails in the Nix sandbox on the CI runner (no network). Archivo is vendored as a latin-subset variable woff2 with its weights and widths.
const archivo = localFont({
  src: "./fonts/Archivo-Variable.woff2",
  variable: "--font-archivo",
  display: "swap",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
});

// Signed-in state comes from the session cookie, so nothing here may be prerendered at build time.
export const dynamic = "force-dynamic";

const description =
  "Everything happening at Carnegie Mellon, around your week: classes, office hours, clubs and events on one calendar.";

export const metadata: Metadata = {
  title: { default: "CMU Cal", template: "%s | CMU Cal" },
  description,
  openGraph: { type: "website", siteName: "CMU Cal", title: "CMU Cal", description },
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};

// --canvas in globals.css
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ececee" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0c0e" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The API links or creates the users row itself on the first authenticated call (AuthProvider asks for /users/me), so nothing is sent from here.
  const profile = await getSessionProfile();

  return (
    <AuthProvider initialUser={profile}>
      <html lang="en" className="h-full" suppressHydrationWarning>
        <body className={`${archivo.variable} font-sans antialiased h-full`}>
          <PostHogPageViews
            apiKey={process.env.PUBLIC_POSTHOG_KEY}
            apiHost={process.env.PUBLIC_POSTHOG_HOST}
          />
          <ToastProvider>
            <GcalEventsProvider>
              <EventStateProvider>
                <ScheduleProvider>
                  <CalendarProvider>
                    <ThemeProvider>
                      <SignedIn>
                        <FirstSchedule />
                        <ModalRender />
                        <Frame>{children}</Frame>
                      </SignedIn>
                      <SignedOut>
                        <div className="flex h-full flex-col">
                          <SignedOutNav />
                          <Welcome />
                        </div>
                      </SignedOut>
                    </ThemeProvider>
                  </CalendarProvider>
                </ScheduleProvider>
              </EventStateProvider>
            </GcalEventsProvider>
          </ToastProvider>
        </body>
      </html>
    </AuthProvider>
  );
}
