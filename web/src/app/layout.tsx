import "~/styles/globals.css";
import localFont from "next/font/local";
import { GeistMono } from "geist/font/mono";

import type { Metadata, Viewport } from "next";
import ThemeProvider from "@components/ThemeProvider";
import FirstSchedule from "@components/FirstSchedule";
import Navbar from "@components/Navbar";
import SignedOutNav from "@components/SignedOutNav";
import BottomNav from "@components/BottomNav";
import Welcome from "@components/Welcome";
import { AuthProvider, SignedIn, SignedOut } from "~/context/AuthContext";
import { GcalEventsProvider } from "../context/GCalEventsContext";
import { EventStateProvider } from "~/context/EventStateContext";
import { ToastProvider } from "~/context/ToastContext";
import { CalendarProvider } from "~/context/CalendarContext";
import { ScheduleProvider } from "~/context/ScheduleContext";
import EventPopover from "@components/EventPopover";
import ModalRender from "@components/ModalRender";
import PostHogPageViews from "@components/PostHogPageViews";
import { getSessionProfile } from "~/server/auth/current";

// next/font/google downloads at build time, which fails in the Nix sandbox on the CI runner (no network). Inter is vendored as a latin-subset variable woff2, and Geist Mono comes from the self-hosted `geist` package, which already exposes the same --font-geist-mono variable. Rendering is unchanged.
const inter = localFont({
  src: "./fonts/Inter-Variable.woff2",
  variable: "--font-inter",
  display: "swap",
  weight: "100 900",
});

// Signed-in state comes from the session cookie, so nothing here may be prerendered at build time.
export const dynamic = "force-dynamic";

const description =
  "Everything happening at Carnegie Mellon, around your week: classes, office hours, clubs and events on one calendar.";

export const metadata: Metadata = {
  title: { default: "CMUCal", template: "%s | CMUCal" },
  description,
  openGraph: { type: "website", siteName: "CMUCal", title: "CMUCal", description },
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};

// --surface in globals.css
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1115" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The API links or creates the users row itself on the first authenticated call (AuthProvider asks for /users/me), so nothing is sent from here.
  const profile = await getSessionProfile();

  return (
    <AuthProvider initialUser={profile}>
      <html lang="en" className="h-full" suppressHydrationWarning>
        <body className={`${inter.variable} ${GeistMono.variable} font-sans antialiased h-full`}>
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
                        <div className="flex flex-col h-full">
                          <Navbar />
                          <main className="flex-1 overflow-auto">
                            <ModalRender />
                            <EventPopover />
                            {children}
                          </main>
                          <BottomNav />
                        </div>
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
