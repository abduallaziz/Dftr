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
  /** The employee's recorded free washes for the day (null/absent = none known). */
  free?: { large: number; small: number } | null;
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

/** The plain-text day summary the counter copies after confirming (made to be pasted into a chat).
 *  One line per figure (a wash type's large and small are separate lines). Zero values are never printed, and a section
 *  with nothing in it (title, icon and spacing included) is left out entirely. */
export function buildCountSummary({ lang, date, confirmedAt, breakdown, notes, free }: Input): string {
  const t = (key: string, params?: Record<string, string | number>) => translate(lang, key, params);
  const n = (v: number) => formatInt(v, lang);
  const sizeLines = (large: number, small: number) => [
    ...(large > 0 ? [`• ${t("accountant.large")}: ${n(large)}`] : []),
    ...(small > 0 ? [`• ${t("accountant.small")}: ${n(small)}`] : []),
  ];
  /** "• Full wash: Large 18" / "• Full wash: Small 41" - one line per non-zero size. */
  const typeLines = (k: (typeof WASH_TYPES)[number], large: number, small: number) => [
    ...(large > 0 ? [`• ${t(`accountant.wash.${k}`)}: ${t("accountant.large")} ${n(large)}`] : []),
    ...(small > 0 ? [`• ${t(`accountant.wash.${k}`)}: ${t("accountant.small")} ${n(small)}`] : []),
  ];
  const blocks: string[][] = [];

  const head = [`🚗 ${t("summary.title")}`, `📅 ${formatDate(date, lang, { weekday: true })}`];
  if (confirmedAt) head.push(`🕒 ${formatClock(confirmedAt, lang)}`);
  blocks.push(head);

  for (const p of DAY_PERIODS) {
    const rows = WASH_TYPES.flatMap((k) => typeLines(k, breakdown[p][k].large, breakdown[p][k].small));
    if (rows.length === 0) continue;
    blocks.push([`${p === "morning" ? "☀️" : "🌙"} ${t(`summary.${p}`)} (${n(sums(breakdown[p]).total)})`, ...rows]);
  }

  // Whole day: by wash type (both periods together), then the final figures.
  const byType = WASH_TYPES.map((k) => ({
    k,
    large: DAY_PERIODS.reduce((a, p: DayPeriod) => a + breakdown[p][k].large, 0),
    small: DAY_PERIODS.reduce((a, p: DayPeriod) => a + breakdown[p][k].small, 0),
  }));
  const dayLarge = byType.reduce((a, x) => a + x.large, 0);
  const daySmall = byType.reduce((a, x) => a + x.small, 0);

  const types = byType.flatMap((x) => typeLines(x.k, x.large, x.small));
  if (types.length > 0) blocks.push([`📊 ${t("summary.byType")}`, ...types]);

  blocks.push(["━━━━━━━━━━", `✅ ${t("summary.final", { total: n(dayLarge + daySmall) })}`, ...sizeLines(dayLarge, daySmall)]);

  // Free washes are the employee's record (separate from the camera count); shown only when there are some.
  if (free && free.large + free.small > 0) {
    blocks.push([`🎁 ${t("summary.freeLine", { total: n(free.large + free.small) })}`, ...sizeLines(free.large, free.small)]);
    // The real figure: the camera count minus the free washes, per size (never below zero).
    const netLarge = Math.max(0, dayLarge - free.large);
    const netSmall = Math.max(0, daySmall - free.small);
    blocks.push([`🟰 ${t("summary.net", { total: n(netLarge + netSmall) })}`, ...sizeLines(netLarge, netSmall)]);
  }

  if (notes.length > 0) blocks.push([`📝 ${t("summary.notes")}`, ...notes.map((note, i) => `${n(i + 1)}. ${note}`)]);
  return blocks.map((b) => b.join("\n")).join("\n\n");
}
