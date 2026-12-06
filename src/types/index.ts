export type Lang = "ar" | "en" | "bn";
export type Role = "employee" | "accountant" | "admin";

export interface Category {
  id: string;
  name_ar: string;
  name_en: string;
  name_bn: string;
  icon: string;
  sort_order: number;
  is_active?: boolean;
}

export type PaymentMethod = "cash" | "card";

export interface Expense {
  id: number;
  category_id: string;
  amount: number;
  created_at: string;
  report_date?: string;
  /** The employee's own attempt identity, returned so the app can verify whether an attempt was saved. */
  client_key?: string;
  /** How it was paid; absent on rows from an older server (= cash). */
  payment_method?: PaymentMethod;
  /** "Other" items: the employee's text and its translations (a language may be missing until translated). */
  note_ar?: string | null;
  note_en?: string | null;
  note_bn?: string | null;
  note_src?: Lang | null;
}

export interface DailyReport {
  report_date: string;
  employee_total_cars: number | null;
  free_large: number;
  free_small: number;
  mada: number;
  visa: number;
  mastercard: number;
  cash: number;
}

export type PaymentKey = "mada" | "visa" | "mastercard" | "cash";
export const PAYMENT_KEYS: readonly PaymentKey[] = ["mada", "visa", "mastercard", "cash"];

export interface EmployeeToday {
  date: string;
  categories: Category[];
  daily: DailyReport | null;
  expenses: Expense[];
  /** Only present once the employee has saved their own count and the accountant has recorded theirs. */
  accountant_total_cars: number | null;
}

export interface Summary {
  total_expenses: number;
  entries_count: number;
  by_category: Record<string, number>;
  free_large: number;
  free_small: number;
  mada?: number;
  visa?: number;
  mastercard?: number;
  cash?: number;
  total_cars: number;
  free_cars_on_total_days: number;
  days_match: number;
  days_mismatch: number;
}

/** One expense of the "Other" category, with the item name in the three languages. */
export interface OtherItem {
  id: number;
  report_date: string;
  amount: number;
  payment_method?: PaymentMethod;
  note_ar?: string | null;
  note_en?: string | null;
  note_bn?: string | null;
  note_src?: Lang | null;
}

export interface DailyRow {
  report_date: string;
  has_report: boolean;
  free_large: number | null;
  free_small: number | null;
  mada: number | null;
  visa: number | null;
  mastercard: number | null;
  cash: number | null;
  total_cars: number | null;
  employee_total_cars: number | null;
  total_expenses: number;
  by_category: Record<string, number>;
  entries_count: number;
}

export interface DailyPage {
  total_count: number;
  rows: DailyRow[];
}

export interface DayEntry {
  id: number;
  category_id: string;
  amount: number;
  created_at: string;
  payment_method?: PaymentMethod;
  note_ar?: string | null;
  note_en?: string | null;
  note_bn?: string | null;
  note_src?: Lang | null;
}

export type Period = "daily" | "weekly" | "monthly" | "yearly" | "custom";

export interface DateRange {
  from: string;
  to: string;
}

export interface AdminExpense extends Expense {
  report_date: string;
}

export interface AdminDay {
  today: string;
  daily: DailyReport | null;
  total: {
    report_date: string;
    total_cars: number;
    large_cars?: number | null;
    small_cars?: number | null;
    breakdown?: Breakdown | null;
    count_notes?: string[];
  } | null;
  expenses: AdminExpense[];
  categories: Category[];
}

export interface AuditEntry {
  id: number;
  at: string;
  action: string;
  table_name: string;
  record_key: string;
  before: unknown;
  after: unknown;
}

/** Owner's month-end report. */
export interface MonthLine { amount: number; count: number; total: number; note_ar?: string | null; note_en?: string | null; note_bn?: string | null; note_src?: Lang | null }
export interface MonthCategory { category_id: string; count: number; total: number; lines: MonthLine[] }
export interface MonthSection { total: number; count: number; categories: MonthCategory[] }
export interface OwnerTransfer { id: number; source: "cash" | "card"; amount: number | string; transferred_at: string; reference?: string | null; note?: string | null }
export interface Settlement {
  cash_balance: number; card_balance: number;
  transferred_cash: number; transferred_card: number; transferred_total: number; remaining_total: number;
  available_cash: number; available_card: number; opening_cash: number; opening_card: number;
  transfers: OwnerTransfer[];
}
export interface SizeTotals { large: number; small: number; total: number }
export interface CountDetails {
  days_with_details: number;
  days_total: number;
  large: number;
  small: number;
  total: number;
  by_type: Record<"full" | "exterior" | "interior" | "bestum" | "bestum_full", SizeTotals>;
  by_period: Record<"morning" | "evening", SizeTotals>;
}

export interface MonthReport {
  settlement: Settlement;
  from: string;
  to: string;
  income: { cash: number; mada: number; visa: number; mastercard: number; network: number; total: number };
  cash_expenses: MonthSection;
  card_expenses: MonthSection;
  cars: { total: number; free_large: number; free_small: number; net: number; days: number };
  /** Camera counter details of the period (absent from an older API). */
  count_details?: CountDetails;
  expenses_total: number; expenses_cash: number; expenses_card: number;
  net_cash: number; days_with_report: number; entries: number;
}

/** Wash types the camera counter records, each split by car size, once per period of the day. */
export const WASH_TYPES = ["full", "exterior", "interior", "bestum", "bestum_full"] as const;
export type WashType = (typeof WASH_TYPES)[number];
export const DAY_PERIODS = ["morning", "evening"] as const;
export type DayPeriod = (typeof DAY_PERIODS)[number];
export type WashCounts = Record<WashType, { large: number; small: number }>;
export type Breakdown = Record<DayPeriod, WashCounts>;
export const emptyWashCounts = (): WashCounts => ({
  full: { large: 0, small: 0 },
  exterior: { large: 0, small: 0 },
  interior: { large: 0, small: 0 },
  bestum: { large: 0, small: 0 },
  bestum_full: { large: 0, small: 0 },
});
export const emptyBreakdown = (): Breakdown => ({ morning: emptyWashCounts(), evening: emptyWashCounts() });
