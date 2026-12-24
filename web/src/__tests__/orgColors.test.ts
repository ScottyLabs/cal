import { describe, expect, it } from "vitest";
import { assignOrgColors } from "~/app/utils/orgColors";

describe("assignOrgColors", () => {
  it("gives eight orgs eight colors, even when their ids collide", () => {
    const colors = assignOrgColors([8, 16, 24, 32, 1, 9, 17, 25]);
    expect(new Set(colors.values()).size).toBe(8);
  });

  it("keeps the other colors when an org is removed", () => {
    const before = assignOrgColors([1, 2, 3]);
    const after = assignOrgColors([1, 3]);
    expect(after.get(1)).toBe(before.get(1));
    expect(after.get(3)).toBe(before.get(3));
  });

  it("repeats colors after the palette runs out", () => {
    const colors = assignOrgColors(Array.from({ length: 20 }, (_, i) => i));
    expect([...colors.values()].every((c) => c.startsWith("#") && c !== "#7e7e7e")).toBe(true);
  });
});
