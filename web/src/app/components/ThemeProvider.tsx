"use client"; // This should be client-side

import { createTheme, ThemeProvider as MuiThemeProvider } from "@mui/material/styles";
import { ThemeProvider as NextThemesProvider } from "next-themes";

// MUI sets Roboto, Helvetica, Arial on its own components unless told otherwise.
const muiTheme = createTheme({ typography: { fontFamily: "inherit" } });

export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system">
      <MuiThemeProvider theme={muiTheme}>{children}</MuiThemeProvider>
    </NextThemesProvider>
  );
}
