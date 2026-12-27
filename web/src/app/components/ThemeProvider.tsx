"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

type Props = { /** For its script, see policy.ts. */ nonce?: string; children: React.ReactNode };

export default function ThemeProvider({ nonce, children }: Props) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system" nonce={nonce}>
      {children}
    </NextThemesProvider>
  );
}
