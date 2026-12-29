import { useTheme } from "next-themes";

const THEMES: Record<string, string> = { system: "System", light: "Light", dark: "Dark" };

/** What the theme is called, and the way to the next one. After that of the system comes the one that looks different. */
export function useNextTheme() {
  const { theme = "system", systemTheme, setTheme } = useTheme();
  const order = systemTheme === "dark" ? ["system", "light", "dark"] : ["system", "dark", "light"];
  return {
    theme: THEMES[theme],
    next: () => setTheme(order[(order.indexOf(theme) + 1) % order.length]!),
  };
}
