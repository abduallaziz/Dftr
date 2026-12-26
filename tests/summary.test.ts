import { describe, expect, it } from "vitest";
import { buildCountSummary } from "../src/utils/countSummary";
import { emptyBreakdown, type Breakdown } from "../src/types";

const bd = (): Breakdown => {
  const b = emptyBreakdown();
  b.morning = { full: { large: 9, small: 14 }, exterior: { large: 4, small: 7 }, interior: { large: 1, small: 2 }, bestum: { large: 6, small: 7 }, bestum_full: { large: 2, small: 3 } };
  b.evening.full = { large: 3, small: 2 };
  b.evening.bestum_full = { large: 1, small: 0 };
  return b;
};

describe("buildCountSummary (ar)", () => {
  const text = buildCountSummary({
    lang: "ar",
    date: "2026-12-06",
    confirmedAt: "2026-12-06T20:45:00Z", // 23:45 Riyadh
    breakdown: bd(),
    notes: ["سيارة كبيرة دخلت مرتين", "الكاميرا متوقفة"],
  });
  const lines = text.split("\n");

  it("has the title, the day, the date and the confirmation time", () => {
    expect(lines[0]).toBe("🚗 ملخص عدّ السيارات");
    expect(lines[1]).toContain("6");
    expect(lines[1]).toContain("2026");
    expect(lines[2]).toMatch(/^🕒 وقت التأكيد: 11:45/);
  });
  it("lists the four wash types per period with sums", () => {
    expect(text).toContain("☀️ الفترة الصباحية");
    expect(text).toContain("🌙 الفترة المسائية");
    expect(text).toContain("• غسيل كامل: كبيرة 9 | صغيرة 14");
    expect(text).toContain("• بستم: كبيرة 6 | صغيرة 7");
    expect(text).toContain("• بستم كامل: كبيرة 2 | صغيرة 3");
    expect(text).toContain("المجموع: 55 (كبيرة 22 | صغيرة 33)");
    expect(text).toContain("المجموع: 6 (كبيرة 4 | صغيرة 2)".replace("6 (كبيرة 4 | صغيرة 2)", "6 (كبيرة 4 | صغيرة 2)"));
  });
  it("totals by size and by wash type add up to the final total", () => {
    expect(text).toContain("• السيارات الكبيرة: 26");
    expect(text).toContain("• السيارات الصغيرة: 35");
    expect(text).toContain("• غسيل كامل: 28 (كبيرة 12 | صغيرة 16)");
    expect(text).toContain("• خارجي فقط: 11 (كبيرة 4 | صغيرة 7)");
    expect(text).toContain("• داخلي فقط: 3 (كبيرة 1 | صغيرة 2)");
    expect(text).toContain("• بستم: 13 (كبيرة 6 | صغيرة 7)");
    expect(text).toContain("• بستم كامل: 6 (كبيرة 3 | صغيرة 3)");
    expect(text).toContain("✅ الإجمالي النهائي: 61 سيارة");
    expect(text).toContain("كبيرة 26 | صغيرة 35");
    expect(28 + 11 + 3 + 13 + 6).toBe(61);
  });
  it("hides zero cells, empty rows and empty sections", () => {
    const e = emptyBreakdown();
    e.morning.full = { large: 5, small: 0 };
    const z = buildCountSummary({ lang: "ar", date: "2026-12-06", confirmedAt: null, breakdown: e, notes: [], free: { large: 0, small: 0 } });
    expect(z).toContain("• غسيل كامل: كبيرة 5");
    expect(z).not.toContain("صغيرة");
    expect(z).not.toContain("🌙"); // empty evening period: title and icon gone
    expect(z).not.toContain("خارجي");
    expect(z).not.toContain("🎁");
    expect(z).not.toContain("📝");
    expect(z).not.toMatch(/\b0\b/);
    expect(z).not.toMatch(/\n\n\n/); // no stray blank lines
  });
  it("adds a standalone free-washes section from the recorded numbers", () => {
    const f = buildCountSummary({ lang: "ar", date: "2026-12-06", confirmedAt: null, breakdown: bd(), notes: [], free: { large: 3, small: 0 } });
    expect(f).toContain("🎁 الغسيل المجاني\n• مجاني كبيرة: 3\n• إجمالي المجاني: 3");
    expect(f).not.toContain("مجاني صغيرة");
    const g = buildCountSummary({ lang: "ar", date: "2026-12-06", confirmedAt: null, breakdown: bd(), notes: [], free: { large: 2, small: 4 } });
    expect(g).toContain("• مجاني كبيرة: 2\n• مجاني صغيرة: 4\n• إجمالي المجاني: 6\n\n✅ الإجمالي الفعلي بعد المجاني: 55 سيارة\nكبيرة 24 | صغيرة 31");
  });
  it("numbers the notes and omits the section when there are none", () => {
    expect(text).toContain("📝 ملاحظات\n1. سيارة كبيرة دخلت مرتين\n2. الكاميرا متوقفة");
    const none = buildCountSummary({ lang: "ar", date: "2026-12-06", confirmedAt: null, breakdown: bd(), notes: [] });
    expect(none).not.toContain("ملاحظات");
    expect(none).not.toContain("🕒");
  });
  it("never contains the employee's count", () => {
    expect(text).not.toContain("الموظف");
  });
  it("works in English and Bengali", () => {
    for (const lang of ["en", "bn"] as const) {
      const s = buildCountSummary({ lang, date: "2026-12-06", confirmedAt: "2026-12-06T20:45:00Z", breakdown: bd(), notes: [] });
      expect(s).not.toMatch(/summary\.|accountant\.|\{\w+\}/); // no missing key or unfilled placeholder
      expect(s).toContain("61");
    }
  });
});
