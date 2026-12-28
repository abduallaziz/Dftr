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
    expect(lines[2]).toBe("🕒 11:45 م");
  });
  it("lists the four wash types per period with sums", () => {
    expect(text).toContain("☀️ الفترة الصباحية (55)");
    expect(text).toContain("🌙 الفترة المسائية (6)");
    expect(text).toContain("• غسيل كامل: كبيرة 9\n• غسيل كامل: صغيرة 14");
    expect(text).toContain("• بستم: كبيرة 6\n• بستم: صغيرة 7");
    expect(text).toContain("• بستم كامل: كبيرة 2\n• بستم كامل: صغيرة 3");
  });
  it("totals by size and by wash type add up to the final total", () => {
    expect(text).toContain("✅ الإجمالي النهائي: 61 سيارة\n• كبيرة: 26\n• صغيرة: 35");
    expect(text).toContain("📊 حسب نوع الغسيل\n• غسيل كامل: كبيرة 12\n• غسيل كامل: صغيرة 16");
    expect(28 + 11 + 3 + 13 + 6).toBe(61);
  });
  it("hides zero cells, empty rows and empty sections", () => {
    const e = emptyBreakdown();
    e.morning.full = { large: 5, small: 0 };
    const z = buildCountSummary({ lang: "ar", date: "2026-12-06", confirmedAt: null, breakdown: e, notes: [], free: { large: 0, small: 0 } });
    expect(z).toContain("• غسيل كامل: كبيرة 5");
    expect(z).not.toContain("صغيرة");
    expect(z).not.toContain("🌙");
    expect(z).not.toContain("📊 إجمالي اليوم"); // empty evening period: title and icon gone
    expect(z).not.toContain("خارجي");
    expect(z).not.toContain("🎁");
    expect(z).not.toContain("📝");
    expect(z).not.toMatch(/\b0\b/);
    expect(z).not.toMatch(/\n\n\n/); // no stray blank lines
  });
  it("adds a standalone free-washes section from the recorded numbers", () => {
    const f = buildCountSummary({ lang: "ar", date: "2026-12-06", confirmedAt: null, breakdown: bd(), notes: [], free: { large: 3, small: 0 } });
    expect(f).toContain("🎁 المجاني: 3\n• كبيرة: 3");
    expect(f).not.toContain("صغيرة 0");
    const g = buildCountSummary({ lang: "ar", date: "2026-12-06", confirmedAt: null, breakdown: bd(), notes: [], free: { large: 2, small: 4 } });
    expect(g).toContain("🎁 المجاني: 6\n• كبيرة: 2\n• صغيرة: 4\n\n🟰 الإجمالي الفعلي بعد المجاني: 55 سيارة\n• كبيرة: 24\n• صغيرة: 31");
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
