import { type Config } from "tailwindcss";
import { fontFamily } from "tailwindcss/defaultTheme";

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
/** See-through, so that it works on the canvas and on a sheet. */
const share = (name: string, alpha: number) =>
  `rgb(var(--${name}) / calc(${alpha} * <alpha-value>))`;

export default {
  darkMode: "class", // Enable dark mode using the class strategy
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-archivo)", ...fontFamily.sans],
      },
      // Values for light and dark are in src/styles/globals.css, so these need no dark: variant.
      colors: {
        canvas: token("canvas"),
        surface: token("surface"),
        raised: token("raised"),
        fill: share("ink", 0.05),
        "fill-strong": share("ink", 0.09),
        line: share("ink", 0.1),
        "line-strong": share("ink", 0.17),
        ink: token("ink"),
        muted: token("muted"),
        faint: token("faint"),
        now: token("now"),
      },
      boxShadow: {
        float: "0 0 0 1px rgb(var(--ink) / 0.08), 0 20px 50px -12px rgb(0 0 0 / 0.35)",
      },
    },
  },
  plugins: [],
} satisfies Config;
