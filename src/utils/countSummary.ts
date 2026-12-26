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
 *  Zero values are never printed: a zero size is dropped from its row, a zero row from its section, and a section with
 *  nothing in it (title, icon and spacing included) is left out entirely. */
export function buildCountSummary({ lang, date, confirmedAt, breakdown, notes, free }: Input): string {
  const t = (key: string, params?: Record<string, string | number>) => translate(lang, key, params);
  const n = (v: number) => formatInt(v, lang);
  /** "Large 9 | Small 14", leaving out whichever size is zero. */
  const sizes = (large: number, small: number) =>
    [large > 0 ? t("summary.sizeLarge", { n: n(large) }) : "", small > 0 ? t("summary.sizeSmall", { n: n(small) }) : ""].filter(Boolean).join(" | ");
  const withTotal = (key: string, large: number, small: number) => t(key, { total: n(large + small), sizes: sizes(large, small) });
  const blocks: string[][] = [];

  const head = [`🚗 ${t("summary.title")}`, `📅 ${formatDate(date, lang, { weekday: true })}`];
  if (confirmedAt) head.push(`🕒 ${t("summary.confirmedAt", { time: formatClock(confirmedAt, lang) })}`);
  blocks.push(head);

  for (const p of DAY_PERIODS) {
    const rows = WASH_TYPES.filter((k) => breakdown[p][k].large + breakdown[p][k].small > 0).map(
      (k) => `• ${t(`accountant.wash.${k}`)}: ${sizes(breakdown[p][k].large, breakdown[p][k].small)}`,
    );
    if (rows.length === 0) continue;
    const s = sums(breakdown[p]);
    blocks.push([`${p === "morning" ? "☀️" : "🌙"} ${t(`summary.${p}`)}`, ...rows, withTotal("summary.periodSum", s.large, s.small)]);
  }

  // Whole day: by size, then by wash type (both periods together), then the final figure.
  const byType = WASH_TYPES.map((k) => {
    const large = DAY_PERIODS.reduce((a, p: DayPeriod) => a + breakdown[p][k].large, 0);
    const small = DAY_PERIODS.reduce((a, p: DayPeriod) => a + breakdown[p][k].small, 0);
    return { k, large, small };
  });
  const dayLarge = byType.reduce((a, x) => a + x.large, 0);
  const daySmall = byType.reduce((a, x) => a + x.small, 0);
  const day: string[] = [];
  if (dayLarge > 0) day.push(`• ${t("summary.allLarge")}: ${n(dayLarge)}`);
  if (daySmall > 0) day.push(`• ${t("summary.allSmall")}: ${n(daySmall)}`);
  if (day.length > 0) blocks.push([`📊 ${t("summary.dayTotal")}`, ...day]);

  const types = byType.filter((x) => x.large + x.small > 0).map((x) => `• ${t(`accountant.wash.${x.k}`)}: ${withTotal("summary.typeRow", x.large, x.small)}`);
  if (types.length > 0) blocks.push([t("summary.byType"), ...types]);

  const final = [`✅ ${t("summary.final", { total: n(dayLarge + daySmall) })}`];
  const split = sizes(dayLarge, daySmall);
  if (split) final.push(split);
  blocks.push(final);

  // Free washes are the employee's record (separate from the camera count); shown only when there are some.
  if (free && free.large + free.small > 0) {
    const rows = [`🎁 ${t("summary.freeTitle")}`];
    if (free.large > 0) rows.push(`• ${t("summary.freeLarge")}: ${n(free.large)}`);
    if (free.small > 0) rows.push(`• ${t("summary.freeSmall")}: ${n(free.small)}`);
    rows.push(`• ${t("summary.freeTotal")}: ${n(free.large + free.small)}`);
    blocks.push(rows);
    // The real figure: the camera count minus the free washes, per size (never below zero).
    const netLarge = Math.max(0, dayLarge - free.large);
    const netSmall = Math.max(0, daySmall - free.small);
    const net = [`✅ ${t("summary.net", { total: n(netLarge + netSmall) })}`];
    const netSplit = sizes(netLarge, netSmall);
    if (netSplit) net.push(netSplit);
    blocks.push(net);
  }

  if (notes.length > 0) blocks.push([`📝 ${t("summary.notes")}`, ...notes.map((note, i) => `${n(i + 1)}. ${note}`)]);
  return blocks.map((b) => b.join("\n")).join("\n\n");
}
