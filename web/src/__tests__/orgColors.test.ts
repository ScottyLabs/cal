import { expect, it } from "vitest";
import { assignOrgColors } from "~/app/utils/orgColors";

it("gives eight orgs eight colors, the same ones every time", () => {
  const ids = [8, 16, 24, 32, 1, 9, 17, 25];
  const colors = assignOrgColors(ids);
  expect(new Set(colors.values()).size).toBe(8);
  expect(assignOrgColors(ids)).toEqual(colors);
});

it("keeps the colors when an org is removed, and gives its color to the next", () => {
  const before = assignOrgColors([1, 2, 3]);
  const after = assignOrgColors([1, 3], before);
  expect(after.get(1)).toBe(before.get(1));
  expect(after.get(3)).toBe(before.get(3));
  expect(assignOrgColors([1, 3, 4], after).get(4)).toBe(before.get(2));
});

it("repeats colors after the palette runs out", () => {
  const colors = assignOrgColors(Array.from({ length: 20 }, (_, i) => i));
  expect([...colors.values()].every((color) => /^#[0-9a-f]{6}$/.test(color))).toBe(true);
});
