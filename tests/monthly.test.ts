import { describe, expect, it } from "vitest";
import { buildMonthReport, monthRange } from "../supabase/functions/_shared/monthly.ts";

describe("monthRange", () => {
  it("returns first and last day", () => {
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
  it("rejects bad input", () => {
    for (const v of ["2026-13", "2026-00", "26-01", "2026-1", null, 5, "2026-12-01"]) expect(monthRange(v)).toBeNull();
  });
});

describe("buildMonthReport", () => {
  const days = [{ cash: "20000", mada: 100000, visa: "30000.50", mastercard: 24000 }, { cash: 15000, mada: 0, visa: 0, mastercard: 0 }];
  const ex = (category_id: string, amount: number, payment_method: "cash" | "card" = "cash", extra = {}) => ({ category_id, amount, payment_method, ...extra });
  it("sums income and splits cash / network", () => {
    const r = buildMonthReport(days, []);
    expect(r.income).toMatchObject({ cash: 35000, mada: 100000, visa: 30000.5, mastercard: 24000, network: 154000.5, total: 189000.5 });
    expect(r.days_with_report).toBe(2);
  });
  it("groups expenses as amount x count per category", () => {
    const list = [...Array.from({ length: 15 }, () => ex("water_truck", 130)), ex("water_truck", 200), ex("soap", 50, "card")];
    const r = buildMonthReport([], list, ["soap", "water_truck"]);
    expect(r.cash_expenses.categories.map((c) => c.category_id)).toEqual(["water_truck"]);
    expect(r.card_expenses.categories.map((c) => c.category_id)).toEqual(["soap"]);
    const w = r.cash_expenses.categories[0]!;
    expect(w.total).toBe(2150);
    expect(w.lines[0]).toMatchObject({ amount: 130, count: 15, total: 1950 });
    expect(w.lines[1]).toMatchObject({ amount: 200, count: 1 });
  });
  it("net cash = cash income - cash-paid expenses only", () => {
    const r = buildMonthReport(days, [ex("soap", 1000), ex("gas", 400, "card"), { category_id: "gas", amount: 100 }]);
    expect(r.expenses_total).toBe(1500);
    expect(r.expenses_cash).toBe(1100);
    expect(r.expenses_card).toBe(400);
    expect(r.net_cash).toBe(35000 - 1100);
  });
  it("'other' items are grouped by name and price", () => {
    const o = (n: string, a: number) => ex("other", a, "cash", { note_ar: n, note_src: "ar" });
    const r = buildMonthReport([], [o("لمبة", 10), o(" لمبة ", 10), o("ماسورة", 10), o("لمبة", 12)]);
    const lines = r.cash_expenses.categories[0]!.lines;
    expect(lines).toHaveLength(3);
    expect(lines.find((l) => l.note_ar === "لمبة" && l.amount === 10)).toMatchObject({ count: 2, total: 20 });
  });
  it("empty month is all zeros", () => {
    const r = buildMonthReport([], []);
    expect(r).toMatchObject({ expenses_total: 0, net_cash: 0, cash_expenses: { categories: [] } });
  });
  it("cars: accountant total wins, employee total fills gaps, free washes are subtracted", () => {
    const d = [
      { report_date: "2026-12-01", free_large: 2, free_small: 3, employee_total_cars: 40, cash: 0, mada: 0, visa: 0, mastercard: 0 },
      { report_date: "2026-12-02", free_large: 1, free_small: 0, employee_total_cars: 30, cash: 0, mada: 0, visa: 0, mastercard: 0 },
      { report_date: "2026-12-03", free_large: 9, free_small: 9, employee_total_cars: null, cash: 0, mada: 0, visa: 0, mastercard: 0 },
    ];
    const r = buildMonthReport(d, [], [], { "2026-12-01": 43 });
    expect(r.cars).toEqual({ total: 73, free_large: 3, free_small: 3, net: 67, days: 2 });
  });
});
