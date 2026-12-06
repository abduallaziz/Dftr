import { translate } from "../i18n";
import { DAY_PERIODS, WASH_TYPES, type Breakdown, type DayPeriod, type Lang, type WashCounts } from "../types";
import { formatClock, formatDate, formatInt } from "./format";

interface Input {
  lang: Lang;
  date: string;
  /** ISO timestamp of the confirmation. */
  confirmedAt: string | null;
  breakdown: Breakdown;
  notes: string[];
}

const sums = (c: WashCounts) => {
  let large = 0;
  let small = 0;
  for (const k of WASH_TYPES) {
    large += c[k].large;
    small += c[k].small;
  }
  return { large, small, total: large + small };
};

/** The plain-text day summary the counter copies after confirming (made to be pasted into a chat). */
export function buildCountSummary({ lang, date, confirmedAt, breakdown, notes }: Input): string {
  const t = (key: string, params?: Record<string, string | number>) => translate(lang, key, params);
  const n = (v: number) => formatInt(v, lang);
  const lines: string[] = [];

  lines.push(`🚗 ${t("summary.title")}`);
  lines.push(`📅 ${formatDate(date, lang, { weekday: true })}`);
  if (confirmedAt) lines.push(`🕒 ${t("summary.confirmedAt", { time: formatClock(confirmedAt, lang) })}`);

  for (const p of DAY_PERIODS) {
    const icon = p === "morning" ? "☀️" : "🌙";
    lines.push("", `${icon} ${t(`summary.${p}`)}`);
    for (const k of WASH_TYPES) {
      lines.push(`• ${t(`accountant.wash.${k}`)}: ${t("summary.row", { large: n(breakdown[p][k].large), small: n(breakdown[p][k].small) })}`);
    }
    const s = sums(breakdown[p]);
    lines.push(t("summary.periodSum", { large: n(s.large), small: n(s.small), total: n(s.total) }));
  }

  // Whole day: totals by size, then by wash type (both periods together), then the final figure.
  const byType = WASH_TYPES.map((k) => {
    const large = DAY_PERIODS.reduce((a, p: DayPeriod) => a + breakdown[p][k].large, 0);
    const small = DAY_PERIODS.reduce((a, p: DayPeriod) => a + breakdown[p][k].small, 0);
    return { k, large, small, total: large + small };
  });
  const dayLarge = byType.reduce((a, x) => a + x.large, 0);
  const daySmall = byType.reduce((a, x) => a + x.small, 0);
  lines.push("", `📊 ${t("summary.dayTotal")}`);
  lines.push(`• ${t("summary.allLarge")}: ${n(dayLarge)}`);
  lines.push(`• ${t("summary.allSmall")}: ${n(daySmall)}`);
  lines.push("", t("summary.byType"));
  for (const x of byType) lines.push(`• ${t(`accountant.wash.${x.k}`)}: ${t("summary.typeRow", { total: n(x.total), large: n(x.large), small: n(x.small) })}`);
  lines.push("", `✅ ${t("summary.final", { total: n(dayLarge + daySmall) })}`);
  lines.push(t("summary.finalSplit", { large: n(dayLarge), small: n(daySmall) }));

  if (notes.length > 0) {
    lines.push("", `📝 ${t("summary.notes")}`);
    notes.forEach((note, i) => lines.push(`${n(i + 1)}. ${note}`));
  }
  return lines.join("\n");
}
