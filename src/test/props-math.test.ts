import { describe, expect, it } from "vitest";
import { hitRate, statValue } from "@/lib/props-math";

describe("prop hit rates", () => {
  it("counts overs strictly above the line", () => {
    expect(hitRate([30, 25, 20, 27], 25.5, "Over")).toBe(50);
  });
  it("uses only the most recent n games", () => {
    expect(hitRate([30, 30, 10, 10, 10], 25.5, "Over", 2)).toBe(100);
  });
  it("counts unders strictly below the line", () => {
    expect(hitRate([5, 9, 12], 9.5, "Under")).toBe(67);
  });
  it("returns null with no games", () => {
    expect(hitRate([], 10, "Over")).toBeNull();
  });
  it("reads made from made-attempted cells", () => {
    expect(statValue("4-7")).toBe(4);
    expect(statValue("25")).toBe(25);
  });
});
