import { expect, it } from "vitest";
import { hyphenated } from "../app/utils/helpers";

it.each([
  ["ReadMe Printing and Distribution", "ReadMe Printing and Distri-bu-tion"],
  ["Introduction to KGB", "Intro-duction to KGB"],
  // Browsers know where to break these.
  ["a distribution of handouts", "a distribution of handouts"],
])("lets long words of %s break", (title, expected) => {
  expect(hyphenated(title).replaceAll("\u00AD", "-")).toBe(expected);
});
