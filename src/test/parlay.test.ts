import { describe, expect, it } from "vitest";
import { parlayChance, parlayPayout } from "@/lib/parlay";

describe("parlay math", () => {
  it("$10 on two -110 legs pays about $36.45", () => {
    expect(parlayPayout(10, [-110, -110])).toBeCloseTo(36.45, 1);
  });
  it("$10 on one +200 leg pays $30", () => {
    expect(parlayPayout(10, [200])).toBe(30);
  });
  it("hit chance multiplies leg chances", () => {
    expect(parlayChance([0.5, 0.5])).toBe(0.25);
  });
});
