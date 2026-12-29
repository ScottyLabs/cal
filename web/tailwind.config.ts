import { type Config } from "tailwindcss";
import { fontFamily } from "tailwindcss/defaultTheme";

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
/** See-through, so that it works on the canvas and on a sheet. */
const share = (name: string, alpha: number) =>
  `rgb(var(--${name}) / calc(${alpha} * <alpha-value>))`;

export default {
  darkMode: "class", // Enable dark mode using the class strategy
  content: ["./src/**/*.{ts,tsx}"],
  // Only what docs/design.md names. Nothing here extends the defaults, so other sizes, corners and colors do not exist.
  theme: {
    // Below `wide` a page has all the room, as in frame.css.
    screens: { sm: "640px", md: "768px", lg: "1024px", wide: "1100px", xl: "1280px" },
    // By their pixels. 16 is for fields on phones: below it, iOS zooms in on focus.
    fontSize: Object.fromEntries(
      [11, 12, 13, 14, 15, 16, 17, 20, 24, 28, 40].map((size) => [size, `${size}px`]),
    ),
    fontWeight: { normal: "400", medium: "500", semibold: "600", bold: "700", extrabold: "800" },
    letterSpacing: { snug: "-0.01em", tight: "-0.02em", tighter: "-0.03em" },
    borderRadius: {
      none: "0",
      DEFAULT: "4px",
      control: "7px",
      sheet: "10px",
      logo: "22%",
      full: "9999px",
    },
    // Values for light and dark are in src/styles/globals.css, so these need no dark: variant.
    colors: {
      transparent: "transparent",
      current: "currentColor",
      white: "#ffffff",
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
      scrim: "rgb(10 10 14 / 0.28)",
    },
    boxShadow: {
      none: "none",
      float: "0 0 0 1px rgb(var(--ink) / 0.08), 0 20px 50px -12px rgb(0 0 0 / 0.35)",
      outline: "inset 0 0 0 1px rgb(var(--ink) / 0.17)",
      invalid: "inset 0 0 0 1px rgb(var(--now))",
    },
    extend: {
      fontFamily: {
        sans: ["var(--font-archivo)", ...fontFamily.sans],
      },
    },
  },
  plugins: [],
} satisfies Config;
