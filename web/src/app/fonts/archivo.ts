import localFont from "next/font/local";

// next/font/google downloads at build time, which fails in the Nix sandbox on the CI runner (no network). Archivo is vendored as a latin-subset variable woff2 with its weights and widths.
export const archivo = localFont({
  src: "./Archivo-Variable.woff2",
  variable: "--font-archivo",
  display: "swap",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
});
