"use client"; // This should be client-side

import { createTheme, ThemeProvider as MuiThemeProvider } from "@mui/material/styles";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";

// MUI sets Roboto, Helvetica, Arial on its own components unless told otherwise.
const typography = { fontFamily: "inherit" };
const muiThemes = {
  light: createTheme({ typography }),
  dark: createTheme({ typography, palette: { mode: "dark" } }),
};

function MuiTheme({ children }: { children: React.ReactNode }) {
  const { resolvedTheme } = useTheme();
  return (
    <MuiThemeProvider theme={resolvedTheme === "dark" ? muiThemes.dark : muiThemes.light}>
      {children}
    </MuiThemeProvider>
  );
}

export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system">
      <MuiTheme>{children}</MuiTheme>
    </NextThemesProvider>
  );
}
