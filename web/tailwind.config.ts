import { type Config } from "tailwindcss";
import { fontFamily } from "tailwindcss/defaultTheme";

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: "class", // Enable dark mode using the class strategy
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-inter)", ...fontFamily.sans],
      },
      // Values for light and dark are in src/styles/globals.css, so these need no dark: variant.
      colors: {
        surface: token("surface"),
        raised: token("raised"),
        fill: token("fill"),
        "fill-strong": token("fill-strong"),
        line: token("line"),
        ink: token("ink"),
        muted: token("muted"),
        solid: token("solid"),
        "on-solid": token("on-solid"),
        accent: token("accent"),
        "accent-hover": token("accent-hover"),
        "accent-text": token("accent-text"),
        danger: token("danger"),
        "danger-text": token("danger-text"),
      },
      boxShadow: {
        float: "0 8px 30px rgb(0 0 0 / 0.12), 0 1px 3px rgb(0 0 0 / 0.08)",
      },
    },
  },
  plugins: [],
} satisfies Config;
