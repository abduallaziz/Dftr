import type { Breakdown, Category, DailyPage, DateRange, DayEntry, OtherItem, Summary } from "../types";
import { callApi } from "./api";

export interface ListQuery extends DateRange {
  sort: "date" | "amount";
  dir: "asc" | "desc";
  limit: number;
  offset: number;
}

export const accountantApi = {
  categories: (token: string) => callApi<{ categories: Category[] }>("accountant-api", token, { action: "categories" }),
  myTotal: (token: string, date: string) => callApi<{ total_cars: number | null; large_cars: number | null; small_cars: number | null; breakdown: Breakdown | null; notes: string[]; confirmed_at: string | null; employee_total_cars: number | null; free_large?: number | null; free_small?: number | null; locked: boolean }>("accountant-api", token, { action: "my_total", date }),
  settings: (token: string) => callApi<{ show_payments: boolean; today: string }>("accountant-api", token, { action: "settings" }),
  summary: (token: string, r: DateRange) => callApi<{ summary: Summary; other_items?: OtherItem[] }>("accountant-api", token, { action: "summary", ...r }),
  daily: (token: string, q: ListQuery) => callApi<DailyPage>("accountant-api", token, { action: "daily", ...q }),
  setCars: (token: string, date: string, breakdown: Breakdown, notes: string[]) =>
    callApi<{ total: { report_date: string; total_cars: number } }>("accountant-api", token, { action: "set_total_cars", date, breakdown, notes }),
  dayEntries: (token: string, date: string) =>
    callApi<{ entries: DayEntry[] }>("accountant-api", token, { action: "day_entries", date }),
};
