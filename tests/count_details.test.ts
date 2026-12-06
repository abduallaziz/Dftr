import { describe, expect, it } from "vitest";
import { buildCountDetails } from "../supabase/functions/_shared/monthly.ts";

const day = (m: number, e: number) => ({
  report_date: "2026-12-01",
  total_cars: 0,
  breakdown: {
    morning: { full: { large: m, small: m * 2 }, exterior: { large: 1, small: 1 }, interior: { large: 0, small: 0 }, bestum: { large: 2, small: 3 } },
    evening: { full: { large: e, small: 0 }, exterior: { large: 0, small: 0 }, interior: { large: 0, small: 1 }, bestum: { large: 0, small: 0 } },
  },
});

describe("buildCountDetails with bestum_full", () => {
  it("adds the full-bestum cells to its own type and to the totals", () => {
    const d = buildCountDetails([{ breakdown: { morning: { bestum_full: { large: 3, small: 4 } }, evening: { bestum_full: { large: 1, small: 1 }, full: { large: 2, small: 0 } } } }]);
    expect(d.by_type.bestum_full).toEqual({ large: 4, small: 5, total: 9 });
    expect(d.total).toBe(11);
    expect(Object.values(d.by_type).reduce((a, x) => a + x.total, 0)).toBe(d.total);
  });
});

describe("buildCountDetails", () => {
  it("sums sizes, wash types and periods over several days", () => {
    const d = buildCountDetails([day(1, 2), day(3, 4)]);
    // day 1 = (1+2)+(1+1)+(0)+(2+3) + (2)+(1) = 13 ; day 2 = (3+6)+(2)+(5) + (4)+(1) = 21
    expect(d.total).toBe(34);
    expect(d.days_with_details).toBe(2);
    expect(d.days_total).toBe(2);
    expect(d.by_type.bestum).toEqual({ large: 4, small: 6, total: 10 });
    expect(d.by_type.full).toEqual({ large: 1 + 3 + 2 + 4, small: 2 + 6, total: 18 });
    expect(d.by_period.morning.total + d.by_period.evening.total).toBe(d.total);
    expect(d.large + d.small).toBe(d.total);
    const typeSum = Object.values(d.by_type).reduce((a, x) => a + x.total, 0);
    expect(typeSum).toBe(d.total);
  });
  it("counts days recorded as a total only in days_total but adds no details", () => {
    const d = buildCountDetails([day(1, 1), { report_date: "2026-12-02", total_cars: 40, breakdown: null }, { report_date: "2026-12-03", total_cars: 12 }]);
    expect(d.days_total).toBe(3);
    expect(d.days_with_details).toBe(1);
  });
  it("is empty and safe for no rows or malformed data", () => {
    expect(buildCountDetails([]).total).toBe(0);
    const d = buildCountDetails([{ breakdown: "x" }, { breakdown: { morning: 5 } }, { breakdown: { morning: { full: { large: -3, small: "a" } } } }]);
    expect(d.total).toBe(0);
    expect(d.days_total).toBe(3);
  });
});
