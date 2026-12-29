import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { hostStyle, INKS, PALETTE } from "../app/utils/orgColors";

// The rules of docs/design.md that a machine can check. The Tailwind config already leaves out sizes, corners and colors that are not in it.

const ROOT = join(__dirname, "..");
const files = readdirSync(ROOT, { recursive: true, encoding: "utf8" })
  .filter((path) => /\.(tsx?|css)$/.test(path) && !path.startsWith("__tests__"))
  .map((path) => ({ path, text: readFileSync(join(ROOT, path), "utf8") }));

/** "path: what was found", in the files that are not in `except`. */
const uses = (pattern: RegExp, except: RegExp = /^$/) =>
  files
    .filter(({ path }) => !except.test(path))
    .flatMap(({ path, text }) => [...text.matchAll(pattern)].map(([found]) => `${path}: ${found}`));

// Posters are drawn, not set.
const POSTERS = /poster/i;

describe("the look", () => {
  it("has only the text sizes, weights and widths of the scale", () => {
    // The titles of pages fill the room there is.
    const large = uses(/text-\[(?!clamp)[^\]]*\d(px|rem|em)[^\]]*\]/g, /not-found/);
    expect(large).toEqual([]);
    expect(uses(/(?<![\w-])text-(xs|sm|base|lg|[2-9]?xl)(?![\w-])/g)).toEqual([]);
    expect(uses(/font-\[\d+\]|font-weight: (?!(400|500|600|700);)\d+/g, POSTERS)).toEqual([]);
    expect(uses(/font-stretch: ?(?!(72|78|88|100)%)\d+%/g, POSTERS)).toEqual([]);
    expect(uses(/tracking-\[|\[font-stretch/g)).toEqual([]);
  });

  it("has three corners", () => {
    expect(
      uses(/rounded(-\w+)?-\[|(?<![\w-])rounded-(sm|md|lg|[2-9]?xl)\b|border-radius/g),
    ).toEqual([]);
  });

  it("takes its colors from the tokens", () => {
    const own =
      /poster|screen|campus\.css|Horizon|map\.png|orgColors|globals\.css|^app\/layout\.tsx/i;
    expect(uses(/#[\da-f]{6}\b|#[\da-f]{3}(?=["'\];)])/gi, own)).toEqual([]);
    expect(uses(/dark:(?=[a-z[])/g)).toEqual([]);
  });

  // Else a hidden label in it escapes, and the page scrolls as well.
  it("keeps what scrolls in its own box", () => {
    const loose = files.flatMap(({ path, text }) =>
      [
        ...text.matchAll(
          /["`][^"`\n]*overflow-y-(?:auto|scroll)[^"`\n]*["`]|@apply [^;]*overflow-y-(?:auto|scroll)[^;]*;/g,
        ),
      ]
        .filter(([classes]) => !/(?<![\w-])(relative|absolute|fixed)(?![\w-])/.test(classes))
        .map(([classes]) => `${path}: ${classes}`),
    );
    expect(loose).toEqual([]);
  });

  it("uses the name of an @property only in its own file, because it is one for all pages", () => {
    const taken = files.flatMap(({ path, text }) =>
      [...text.matchAll(/@property (--[\w-]+)/g)].flatMap(([, name]) =>
        files
          .filter(
            (other) => other.path !== path && new RegExp(`${name}(?![\\w-])`).test(other.text),
          )
          .map((other) => `${name} of ${path} is in ${other.path}`),
      ),
    );
    expect(taken).toEqual([]);
  });

  it("has no gradients, glass or glows", () => {
    // Hatching and the lines of the hours repeat, and nothing in them fades.
    expect(uses(/(?<!repeating-)(linear|radial|conic)-gradient|backdrop-|blur-/g)).toEqual([]);
    expect(uses(/(?<![\w-])shadow-(sm|md|lg|[2-9]?xl|inner)\b/g)).toEqual([]);
  });
});

describe("the words", () => {
  /** The text in a file that can be on the screen, without class names and what is only logged. */
  function textsIn(path: string, code: string) {
    const found: string[] = [];
    const read = (node: ts.Node) => {
      if (ts.isJsxAttribute(node) && node.name.getText() === "className") return;
      if (ts.isCallExpression(node) && /^console\.|\.replace$/.test(node.expression.getText()))
        return;
      if (ts.isNewExpression(node) && node.expression.getText() === "Error") return;
      if (ts.isJsxText(node) || ts.isStringLiteralLike(node)) found.push(node.text);
      if (ts.isTemplateExpression(node)) {
        found.push(
          [node.head, ...node.templateSpans.map(({ literal }) => literal)]
            .map((part) => part.text)
            .join("_"),
        );
      }
      ts.forEachChild(node, read);
    };
    read(ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
    return found
      .map((text) => text.replaceAll(/\s+/g, " ").trim())
      .filter((text) => text.includes(" "));
  }
  const strings = files
    .filter(({ path }) => /^(app|context)\/.*tsx?$/.test(path))
    .flatMap(({ path, text }) => textsIn(path, text).map((words) => ({ path, words })));
  const saying = (pattern: RegExp) =>
    strings
      .filter(({ words }) => pattern.test(words))
      .map(({ path, words }) => `${path}: ${words}`);

  it("are the ones people use", () => {
    expect(saying(/\b(could not|cannot|do not|does not (?!repeat)|you are|it is)\b/i)).toEqual([]);
    expect(saying(/\b(orgs?|organizations?|occurrences?)\b(?!\/)/)).toEqual([]);
    expect(saying(/[a-z]!( |$)/)).toEqual([]);
  });

  it("do not sound translated", () => {
    expect(
      saying(
        /\b((in|fits?) your week|goes with it|you run|people who run|fits? here|right now\.|would have been|by (itself|themselves)|first-timers?|every section|tied to|the feedback of|a last day)(?!\w)/i,
      ),
    ).toEqual([]);
  });

  it("are the same for the same thing", () => {
    expect(
      saying(
        /\b(coming up|room TBA|ask again|another host|your answers?|answers yet|use again|^stop syncing|select a host)\b/i,
      ),
    ).toEqual([]);
    // Whoever goes still sees it, as canceled.
    expect(saying(/\bremoved from (everyone's|the) calendar\b/i)).toEqual([]);
  });
});

describe("contrast", () => {
  type Rgb = number[];
  const fromHex = (hex: string): Rgb =>
    [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
  const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const encoded = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const times = (matrix: number[][], v: number[]) =>
    matrix.map((row) => row.reduce((sum, n, i) => sum + n * v[i]!, 0));
  const toLab = (rgb: Rgb) =>
    times(
      [
        [0.2104542553, 0.793617785, -0.0040720468],
        [1.9779984951, -2.428592205, 0.4505937099],
        [0.0259040371, 0.7827717662, -0.808675766],
      ],
      times(
        [
          [0.4122214708, 0.5363325363, 0.0514459929],
          [0.2119034982, 0.6806995451, 0.1073969566],
          [0.0883024619, 0.2817188376, 0.6299787005],
        ],
        rgb.map(linear),
      ).map(Math.cbrt),
    );
  const fromLab = (lab: number[]): Rgb =>
    times(
      [
        [4.0767416621, -3.3077115913, 0.2309699292],
        [-1.2684380046, 2.6097574011, -0.3413193965],
        [-0.0041960863, -0.7034186147, 1.707614701],
      ],
      times(
        [
          [1, 0.3963377774, 0.2158037573],
          [1, -0.1055613458, -0.0638541728],
          [1, -0.0894841775, -1.291485548],
        ],
        lab,
      ).map((c) => c ** 3),
    ).map((c) => encoded(Math.min(1, Math.max(0, c))));
  /** As `color-mix(in oklab, a share, b)`. */
  const mix = (a: Rgb, share: number, b: Rgb) => {
    const [x, y] = [toLab(a), toLab(b)];
    return fromLab(x.map((v, i) => v * share + y[i]! * (1 - share)));
  };
  const light = (rgb: Rgb) => times([[0.2126, 0.7152, 0.0722]], rgb.map(linear))[0]!;
  const contrast = (a: Rgb, b: Rgb) => {
    const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
    return (high! + 0.05) / (low! + 0.05);
  };

  const css = files.find(({ path }) => path.endsWith("globals.css"))!.text;
  const themes = [":root", ".dark"].map((name) => {
    const block = css.slice(css.indexOf(`${name} {`)).split("}")[0]!;
    const tokens = new Map(
      [...block.matchAll(/--([\w-]+): ([^;]+);/g)].map(([, name, value]) => [name, value]),
    );
    const value = (token: string) => tokens.get(token)!.replace(/%$/, "");
    const color = (token: string) =>
      value(token)
        .split(" ")
        .map((c) => Number(c) / 255);
    return { name, share: (token: string) => Number(value(token)) / 100, value, color };
  });

  /** What is open in the sidebar: fill-strong on the canvas. */
  const chosenOn = (color: (token: string) => Rgb): Rgb =>
    color("canvas").map((c, i) => c * 0.91 + color("ink")[i]! * 0.09);

  it.each(themes)("is 4.5 for text on every sheet ($name)", ({ color }) => {
    for (const sheet of ["canvas", "surface", "raised"]) {
      for (const text of ["ink", "muted", "faint", "now"]) {
        expect(contrast(color(text), color(sheet)), `${text} on ${sheet}`).toBeGreaterThan(4.49);
      }
    }
    for (const text of ["ink", "muted", "now"]) {
      expect(contrast(color(text), chosenOn(color)), `${text} where it is chosen`).toBeGreaterThan(
        4.49,
      );
    }
  });

  it.each(themes)("is 4.5 in every color of a host ($name)", ({ color, share, value }) => {
    const toward = fromHex(value("toward"));
    for (const hex of PALETTE) {
      const host = fromHex(hex);
      const style = hostStyle(hex) as Record<string, string>;
      const number = mix(host, share(/--([\w-]+)/.exec(style["--number-of"]!)![1]!), toward);
      const tint = mix(host, share("tint"), color("surface"));
      const pairs: [string, Rgb, Rgb][] = [
        ["number on a sheet", number, color("surface")],
        ["number on the canvas", number, color("canvas")],
        ["number where it is chosen", number, chosenOn(color)],
        ["text on its tint", mix(host, share("host-text"), toward), tint],
        ["what moved on its tint", color("now-on-tint"), tint],
        ["text on the full color", fromHex(style["--on-host"]!), host],
      ];
      for (const [what, text, sheet] of pairs) {
        expect(contrast(text, sheet), `${hex}, ${what}`).toBeGreaterThan(4.49);
      }
    }
  });

  it.each(themes)(
    "is 4.5 in every ink of the campus map ($name)",
    ({ name, color, share, value }) => {
      for (const hex of INKS[name === ".dark" ? "dark" : "light"]) {
        const style = hostStyle(hex) as Record<string, string>;
        const mixed = share(/--([\w-]+)/.exec(style["--number-of"]!)![1]!);
        const number = mix(fromHex(hex), mixed, fromHex(value("toward")));
        expect(contrast(number, color("surface")), `${hex}, in the list`).toBeGreaterThan(4.49);
        expect(contrast(fromHex(style["--on-host"]!), fromHex(hex)), hex).toBeGreaterThan(4.49);
      }
    },
  );
});
