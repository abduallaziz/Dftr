// Pure aggregation of the owner's monthly report (no I/O, unit-tested).

export interface DailyRow { cash: number | string; mada: number | string; visa: number | string; mastercard: number | string }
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
export interface MonthReport {
  income: { cash: number; mada: number; visa: number; mastercard: number; network: number; total: number };
  categories: MonthCategory[];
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

export function buildMonthReport(days: DailyRow[], expenses: ExpenseRow[], order: string[] = []): MonthReport {
  const income = { cash: 0, mada: 0, visa: 0, mastercard: 0, network: 0, total: 0 };
  for (const d of days) {
    income.cash += num(d.cash); income.mada += num(d.mada); income.visa += num(d.visa); income.mastercard += num(d.mastercard);
  }
  income.network = income.mada + income.visa + income.mastercard;
  income.total = income.cash + income.network;

  const cats = new Map<string, { count: number; total: number; lines: Map<string, MonthLine> }>();
  let cash = 0, card = 0;
  for (const e of expenses) {
    const amount = num(e.amount);
    if (e.payment_method === "card") card += amount; else cash += amount;
    const c = cats.get(e.category_id) ?? { count: 0, total: 0, lines: new Map() };
    c.count++; c.total += amount;
    // Same price (and, for "other", same item name) = one line "amount × count".
    const name = e.category_id === "other" ? (e.note_src ? String(e[`note_${e.note_src}` as "note_ar"] ?? "").trim().toLowerCase() : "") : "";
    const key = `${name}|${amount.toFixed(2)}`;
    const line = c.lines.get(key) ?? { amount: r2(amount), count: 0, total: 0, ...(name !== "" || e.category_id === "other" ? { note_ar: e.note_ar ?? null, note_en: e.note_en ?? null, note_bn: e.note_bn ?? null, note_src: e.note_src ?? null } : {}) };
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
  const total = cash + card;
  return {
    income: Object.fromEntries(Object.entries(income).map(([k, v]) => [k, r2(v)])) as MonthReport["income"],
    categories, expenses_total: r2(total), expenses_cash: r2(cash), expenses_card: r2(card),
    net_cash: r2(income.cash - cash), days_with_report: days.length, entries: expenses.length,
  };
}
