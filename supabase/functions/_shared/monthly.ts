// Pure aggregation of the owner's monthly report (no I/O, unit-tested).

export interface DailyRow { report_date?: string; free_large?: number | null; free_small?: number | null; employee_total_cars?: number | null; cash: number | string; mada: number | string; visa: number | string; mastercard: number | string }
export interface ExpenseRow {
  category_id: string;
  amount: number | string;
  payment_method?: "cash" | "card" | null;
  note_ar?: string | null; note_en?: string | null; note_bn?: string | null; note_src?: string | null;
}

export interface MonthLine {
  amount: number; count: number; total: number;
  note_ar?: string | null; note_en?: string | null; note_bn?: string | null; note_src?: string | null;
}
export interface MonthCategory { category_id: string; count: number; total: number; lines: MonthLine[] }
export interface MonthSection { total: number; count: number; categories: MonthCategory[] }
export interface MonthCars { total: number; free_large: number; free_small: number; net: number; days: number }
export interface MonthReport {
  income: { cash: number; mada: number; visa: number; mastercard: number; network: number; total: number };
  cash_expenses: MonthSection;
  card_expenses: MonthSection;
  cars: MonthCars;
  expenses_total: number;
  expenses_cash: number;
  expenses_card: number;
  /** Cash income minus the expenses that were paid in cash. */
  net_cash: number;
  days_with_report: number;
  entries: number;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;
const num = (v: number | string | null | undefined): number => Number(v ?? 0) || 0;

/** First and last day of a "YYYY-MM" month, or null when the text is not a valid month. */
export function monthRange(month: unknown): { from: string; to: string } | null {
  if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [y, m] = month.split("-").map(Number) as [number, number];
  if (y < 2020 || y > 2100) return null;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

function section(list: ExpenseRow[], order: string[]): MonthSection {
  const cats = new Map<string, { count: number; total: number; lines: Map<string, MonthLine> }>();
  let sum = 0;
  for (const e of list) {
    const amount = num(e.amount);
    sum += amount;
    const c = cats.get(e.category_id) ?? { count: 0, total: 0, lines: new Map() };
    c.count++; c.total += amount;
    // Same price (and, for "other", same item name) = one line "amount x count".
    const other = e.category_id === "other";
    const name = other && e.note_src ? String(e[`note_${e.note_src}` as "note_ar"] ?? "").trim().toLowerCase() : "";
    const key = `${name}|${amount.toFixed(2)}`;
    const line = c.lines.get(key) ?? { amount: r2(amount), count: 0, total: 0, ...(other ? { note_ar: e.note_ar ?? null, note_en: e.note_en ?? null, note_bn: e.note_bn ?? null, note_src: e.note_src ?? null } : {}) };
    line.count++; line.total += amount;
    c.lines.set(key, line);
    cats.set(e.category_id, c);
  }
  const rank = (id: string): number => { const i = order.indexOf(id); return i < 0 ? 1e6 : i; };
  const categories: MonthCategory[] = [...cats.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
    .map(([category_id, c]) => ({
      category_id, count: c.count, total: r2(c.total),
      lines: [...c.lines.values()].map((l) => ({ ...l, total: r2(l.total) })).sort((a, b) => b.total - a.total),
    }));
  return { total: r2(sum), count: list.length, categories };
}

/** `totals` = the accountant's final count per date; a day without it falls back to the employee's count. */
export function buildMonthReport(days: DailyRow[], expenses: ExpenseRow[], order: string[] = [], totals: Record<string, number> = {}): MonthReport {
  const income = { cash: 0, mada: 0, visa: 0, mastercard: 0, network: 0, total: 0 };
  const cars = { total: 0, free_large: 0, free_small: 0, net: 0, days: 0 };
  const seen = new Set<string>();
  for (const d of days) {
    income.cash += num(d.cash); income.mada += num(d.mada); income.visa += num(d.visa); income.mastercard += num(d.mastercard);
    const date = d.report_date ?? "";
    seen.add(date);
    const t = totals[date] ?? (d.employee_total_cars ?? null);
    // Free washes count against the total only on days that have a total.
    if (t !== null && t !== undefined) { cars.total += t; cars.free_large += num(d.free_large); cars.free_small += num(d.free_small); cars.days++; }
  }
  for (const [date, t] of Object.entries(totals)) if (!seen.has(date)) { cars.total += t; cars.days++; }
  cars.net = cars.total - cars.free_large - cars.free_small;
  income.network = income.mada + income.visa + income.mastercard;
  income.total = income.cash + income.network;

  const cash_expenses = section(expenses.filter((e) => e.payment_method !== "card"), order);
  const card_expenses = section(expenses.filter((e) => e.payment_method === "card"), order);
  return {
    income: Object.fromEntries(Object.entries(income).map(([k, v]) => [k, r2(v)])) as MonthReport["income"],
    cash_expenses, card_expenses, cars,
    expenses_total: r2(cash_expenses.total + card_expenses.total),
    expenses_cash: cash_expenses.total, expenses_card: card_expenses.total,
    net_cash: r2(income.cash - cash_expenses.total), days_with_report: days.length, entries: expenses.length,
  };
}

// ---- Camera counter details (large / small, wash type, period) -------------------------------------------------------

export const COUNT_WASH_TYPES = ["full", "exterior", "interior", "bestum", "bestum_full"] as const;
export const COUNT_PERIODS = ["morning", "evening"] as const;
export interface CountRow { report_date?: string; total_cars?: number | null; breakdown?: unknown }
export interface SizeTotals { large: number; small: number; total: number }
export interface CountDetails {
  /** Days in the range that have a camera count with details (wash type and period). */
  days_with_details: number;
  /** All days in the range that have a camera count (older ones have only a total). */
  days_total: number;
  large: number;
  small: number;
  total: number;
  by_type: Record<(typeof COUNT_WASH_TYPES)[number], SizeTotals>;
  by_period: Record<(typeof COUNT_PERIODS)[number], SizeTotals>;
}

const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);

/** Sums the stored breakdowns of a period. Days without a breakdown (recorded as a total only) are counted in days_total only. */
export function buildCountDetails(rows: CountRow[]): CountDetails {
  const zero = (): SizeTotals => ({ large: 0, small: 0, total: 0 });
  const out: CountDetails = {
    days_with_details: 0, days_total: rows.length, large: 0, small: 0, total: 0,
    by_type: { full: zero(), exterior: zero(), interior: zero(), bestum: zero(), bestum_full: zero() },
    by_period: { morning: zero(), evening: zero() },
  };
  for (const r of rows) {
    const b = r.breakdown;
    if (typeof b !== "object" || b === null) continue;
    out.days_with_details++;
    for (const p of COUNT_PERIODS) {
      const grid = (b as Record<string, unknown>)[p];
      if (typeof grid !== "object" || grid === null) continue;
      for (const k of COUNT_WASH_TYPES) {
        const cell = (grid as Record<string, unknown>)[k];
        const l = count((cell as Record<string, unknown> | undefined)?.large);
        const sm = count((cell as Record<string, unknown> | undefined)?.small);
        out.by_type[k].large += l;
        out.by_type[k].small += sm;
        out.by_type[k].total += l + sm;
        out.by_period[p].large += l;
        out.by_period[p].small += sm;
        out.by_period[p].total += l + sm;
        out.large += l;
        out.small += sm;
        out.total += l + sm;
      }
    }
  }
  return out;
}
