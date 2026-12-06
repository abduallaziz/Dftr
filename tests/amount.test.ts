import { describe, expect, it } from "vitest";
import { parseLooseAmount } from "../src/utils/format";

describe("parseLooseAmount", () => {
  it("accepts plain, decimal, thousands-separated and decimal-comma amounts", () => {
    expect(parseLooseAmount("25725")).toBe(25725);
    expect(parseLooseAmount("25725.5")).toBe(25725.5);
    expect(parseLooseAmount("25,725.00")).toBe(25725);
    expect(parseLooseAmount("1,250,000.00")).toBe(1250000);
    expect(parseLooseAmount("25,5")).toBe(25.5);
  });
  it("rejects zero, negatives, text and 3 decimals", () => {
    for (const v of ["", "0", "0.00", "-5", "abc", "10.005", "1,2,3"]) expect(parseLooseAmount(v)).toBeNull();
  });
});
