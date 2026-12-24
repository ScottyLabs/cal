import "~/styles/globals.css";
import "~/styles/frame.css";
import "~/styles/poster.css";

import type { Metadata, Viewport } from "next";
import ThemeProvider from "@components/ThemeProvider";
import FirstSchedule from "@components/FirstSchedule";
import Frame from "@components/frame/Frame";
import SignedOutFrame from "@components/frame/SignedOutFrame";
import { AuthProvider, SignedIn, SignedOut } from "~/context/AuthContext";
import { GcalEventsProvider } from "../context/GCalEventsContext";
import { EventStateProvider } from "~/context/EventStateContext";
import { ToastProvider } from "~/context/ToastContext";
import { CalendarProvider } from "~/context/CalendarContext";
import { ScheduleProvider } from "~/context/ScheduleContext";
import ModalRender from "@components/ModalRender";
import PostHogPageViews from "@components/PostHogPageViews";
import { getSessionProfile } from "~/server/auth/current";
import { archivo } from "./fonts/archivo";
import { pageTitle } from "./utils/pageTitle";

// Signed-in state comes from the session cookie, so nothing here may be prerendered at build time.
export const dynamic = "force-dynamic";

const description =
  "Everything happening at Carnegie Mellon, around your week: classes, office hours, clubs and events on one calendar.";

export const metadata: Metadata = {
  title: pageTitle("CMU Cal"),
  description,
  openGraph: { type: "website", siteName: "CMU Cal", title: "CMU Cal", description },
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "48x48" }, "/logo.svg"],
    apple: "/apple-touch-icon.png",
  },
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
                        <SignedOutFrame>{children}</SignedOutFrame>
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
