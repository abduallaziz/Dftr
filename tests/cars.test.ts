import { describe, expect, it } from "vitest";
import { parseTotalCars } from "../supabase/functions/_shared/validation.ts";
import { actualCars } from "../src/utils/cars";

describe("parseTotalCars", () => {
  it("accepts valid", () => expect(parseTotalCars({ date: "2025-03-01", total_cars: 40 }).ok).toBe(true));
  it("rejects invalid", () => {
    expect(parseTotalCars({ date: "2025-03-01", total_cars: -1 }).ok).toBe(false);
    expect(parseTotalCars({ date: "2025-03-01", total_cars: 1.5 }).ok).toBe(false);
    expect(parseTotalCars({ date: "bad", total_cars: 1 }).ok).toBe(false);
  });
});

describe("actualCars", () => {
  it("is total minus free", () => expect(actualCars(40, 3, 2)).toBe(35));
  it("is null when total not recorded", () => expect(actualCars(null, 3, 2)).toBeNull());
  it("treats missing free report as 0", () => expect(actualCars(10, null, null)).toBe(10));
});

import { countStatus } from "../src/utils/cars";
describe("countStatus", () => {
  it("covers all states", () => {
    expect(countStatus(null, 5).status).toBe("pending");
    expect(countStatus(10, null).status).toBe("employee_missing");
    expect(countStatus(10, 10)).toEqual({ status: "match", diff: 0 });
    expect(countStatus(10, 8)).toEqual({ status: "mismatch", diff: 2 });
  });
});

describe("parseTotalCars with the large/small split", () => {
  it("derives the total from large + small", () => {
    const r = parseTotalCars({ date: "2025-03-01", large_cars: 12, small_cars: 30 });
    expect(r).toEqual({ ok: true, value: { date: "2025-03-01", total_cars: 42, large_cars: 12, small_cars: 30 } });
  });
  it("ignores a sent total when a split is given", () => {
    const r = parseTotalCars({ date: "2025-03-01", total_cars: 999, large_cars: 1, small_cars: 2 });
    expect(r.ok && r.value.total_cars).toBe(3);
  });
  it("needs both parts and valid numbers", () => {
    expect(parseTotalCars({ date: "2025-03-01", large_cars: 5 }).ok).toBe(false);
    expect(parseTotalCars({ date: "2025-03-01", large_cars: -1, small_cars: 2 }).ok).toBe(false);
    expect(parseTotalCars({ date: "2025-03-01", large_cars: 1.5, small_cars: 2 }).ok).toBe(false);
  });
  it("rejects a sum above the maximum", () => {
    expect(parseTotalCars({ date: "2025-03-01", large_cars: 9000, small_cars: 9000 }).ok).toBe(false);
  });
});

const MORNING = {
  full: { large: 9, small: 14 },
  exterior: { large: 4, small: 7 },
  interior: { large: 1, small: 2 },
  bestum: { large: 6, small: 8 },
};
const EVENING = {
  full: { large: 3, small: 1 },
  exterior: { large: 0, small: 2 },
  interior: { large: 0, small: 0 },
  bestum: { large: 2, small: 5 },
};
const BD = { morning: MORNING, evening: EVENING };

describe("parseTotalCars with the per-wash-type breakdown", () => {
  it("derives large, small and total from both periods and all four wash types (bestum included)", () => {
    const r = parseTotalCars({ date: "2025-03-01", breakdown: BD, notes: ["a", "  b   c "] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // morning 20 large / 31 small, evening 5 large / 8 small
    expect(r.value.large_cars).toBe(25);
    expect(r.value.small_cars).toBe(39);
    expect(r.value.total_cars).toBe(64);
    expect(r.value.notes).toEqual(["a", "b c"]);
  });
  it("ignores any totals sent next to a breakdown", () => {
    const r = parseTotalCars({ date: "2025-03-01", breakdown: BD, total_cars: 1, large_cars: 1, small_cars: 1 });
    expect(r.ok && r.value.total_cars).toBe(64);
  });
  it("rejects a missing wash type, a bad cell or a negative count", () => {
    const { bestum: _omit, ...rest } = MORNING;
    expect(parseTotalCars({ date: "2025-03-01", breakdown: { morning: rest, evening: EVENING } }).ok).toBe(false);
    expect(parseTotalCars({ date: "2025-03-01", breakdown: { morning: MORNING } }).ok).toBe(false); // evening missing
    expect(parseTotalCars({ date: "2025-03-01", breakdown: { morning: MORNING, evening: { ...EVENING, full: { large: -1, small: 0 } } } }).ok).toBe(false);
    expect(parseTotalCars({ date: "2025-03-01", breakdown: { morning: { ...MORNING, full: { large: 1.5, small: 0 } }, evening: EVENING } }).ok).toBe(false);
    expect(parseTotalCars({ date: "2025-03-01", breakdown: "x" }).ok).toBe(false);
  });
  it("rejects a total above the maximum", () => {
    expect(parseTotalCars({ date: "2025-03-01", breakdown: { morning: { ...MORNING, full: { large: 9000, small: 9000 } }, evening: EVENING } }).ok).toBe(false);
  });
  it("validates notes: non-empty text, max 200 chars, max 30", () => {
    expect(parseTotalCars({ date: "2025-03-01", breakdown: BD, notes: [""] }).ok).toBe(false);
    expect(parseTotalCars({ date: "2025-03-01", breakdown: BD, notes: ["x".repeat(201)] }).ok).toBe(false);
    expect(parseTotalCars({ date: "2025-03-01", breakdown: BD, notes: Array(31).fill("x") }).ok).toBe(false);
    expect(parseTotalCars({ date: "2025-03-01", breakdown: BD, notes: [5] }).ok).toBe(false);
    expect(parseTotalCars({ date: "2025-03-01", breakdown: BD, notes: Array(30).fill("x") }).ok).toBe(true);
  });
});

describe("the bestum_full wash type", () => {
  const P = {
    full: { large: 1, small: 1 }, exterior: { large: 0, small: 0 }, interior: { large: 0, small: 0 }, bestum: { large: 2, small: 2 },
  };
  it("is added to large, small and total", () => {
    const r = parseTotalCars({ date: "2025-03-01", breakdown: { morning: { ...P, bestum_full: { large: 4, small: 6 } }, evening: { ...P, bestum_full: { large: 1, small: 0 } } } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.large_cars).toBe(2 * (1 + 2) + 4 + 1);
    expect(r.value.small_cars).toBe(2 * (1 + 2) + 6 + 0);
    expect(r.value.total_cars).toBe(r.value.large_cars! + r.value.small_cars!);
  });
  it("is read as zero from an older page that does not send it", () => {
    const r = parseTotalCars({ date: "2025-03-01", breakdown: { morning: P, evening: P } });
    expect(r.ok && r.value.total_cars).toBe(12);
    expect(r.ok && r.value.breakdown?.morning.bestum_full).toEqual({ large: 0, small: 0 });
  });
  it("rejects a bad bestum_full cell", () => {
    expect(parseTotalCars({ date: "2025-03-01", breakdown: { morning: { ...P, bestum_full: { large: -1, small: 0 } }, evening: P } }).ok).toBe(false);
  });
});
