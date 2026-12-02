import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Printer } from "lucide-react";
import { ErrorBanner, Spinner } from "../../components/Feedback";
import { errorMessage, useI18n } from "../../i18n";
import { adminApi } from "../../services/admin";
import type { Category, MonthLine, MonthReport } from "../../types";
import { categoryName } from "../../utils/category";
import { formatMonth, formatSarParts } from "../../utils/format";
import { itemText } from "../../utils/item";

function shiftMonth(m: string, n: number): string {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default function MonthlyReport({ token, today, categories }: { token: string; today: string; categories: Category[] }) {
  const { t, lang, dir } = useI18n();
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<MonthReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;

  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    adminApi.monthReport(token, month).then((r) => live && setData(r)).catch((e: unknown) => live && setError(errorMessage(t, e)));
    return () => {
      live = false;
    };
  }, [token, month, t]);

  const money = (v: number, strong = false) => {
    const p = formatSarParts(v, lang);
    return <span className={`whitespace-nowrap tabular-nums ${strong ? "font-bold" : ""}`} dir="ltr">{p.amount} <small className="text-xs font-normal text-slate-500">{p.unit}</small></span>;
  };
  const nameOf = (id: string) => {
    const c = categories.find((x) => x.id === id);
    return c ? categoryName(c, lang) : id;
  };
  const lineName = (l: MonthLine): string | null => itemText(l, lang)?.text ?? null;

  return (
    <section className="space-y-4" aria-label={t("monthly.title")}>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 print:hidden">
        <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label={t("monthly.prev")} className="rounded-lg border border-slate-200 p-2"><Prev className="h-5 w-5" /></button>
        <input type="month" value={month} max={thisMonth} onChange={(e) => /^\d{4}-\d{2}$/.test(e.target.value) && setMonth(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
        <button type="button" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))} aria-label={t("monthly.next")} className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"><Next className="h-5 w-5" /></button>
        <button type="button" onClick={() => window.print()} className="ms-auto flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"><Printer className="h-4 w-4" aria-hidden /> {t("monthly.print")}</button>
      </div>
      {error && <ErrorBanner message={error} onRetry={() => setMonth((m) => m)} />}
      {!data && !error && <Spinner />}
      {data && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4" data-testid="month-report">
          <h2 className="text-xl font-bold">{t("monthly.title")} · {formatMonth(`${data.month}-01`, lang)}</h2>
          {data.days_with_report === 0 && data.entries === 0 ? <p className="text-sm text-slate-500">{t("monthly.empty")}</p> : (
            <>
              <div>
                <h3 className="mb-2 font-bold text-emerald-800">{t("monthly.income")}</h3>
                <dl className="divide-y divide-slate-100 text-sm">
                  <Row label={t("monthly.cash")} value={money(data.income.cash)} />
                  <Row label={t("monthly.network")} value={money(data.income.network)} />
                  <Row sub label={t("admin.f.mada")} value={money(data.income.mada)} />
                  <Row sub label={t("admin.f.visa")} value={money(data.income.visa)} />
                  <Row sub label={t("admin.f.mastercard")} value={money(data.income.mastercard)} />
                  <Row strong label={t("monthly.incomeTotal")} value={money(data.income.total, true)} />
                </dl>
              </div>
              <div>
                <h3 className="mb-2 font-bold text-red-800">{t("monthly.expenses")}</h3>
                <div className="space-y-3 text-sm">
                  {data.categories.map((c) => (
                    <div key={c.category_id} className="rounded-lg border border-slate-100 p-2">
                      <div className="flex items-center justify-between gap-2 font-semibold"><span>{nameOf(c.category_id)}</span>{money(c.total, true)}</div>
                      <ul className="mt-1 space-y-0.5 text-slate-600">
                        {c.lines.map((l, i) => (
                          <li key={i} className="flex items-center justify-between gap-2">
                            <span dir="auto">{lineName(l) ?? ""}</span>
                            <span className="whitespace-nowrap tabular-nums" dir="ltr">{formatSarParts(l.amount, lang).amount} × {l.count} = {formatSarParts(l.total, lang).amount}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                <dl className="mt-2 divide-y divide-slate-100 text-sm">
                  <Row sub label={t("monthly.paidCash")} value={money(data.expenses_cash)} />
                  <Row sub label={t("monthly.paidCard")} value={money(data.expenses_card)} />
                  <Row strong label={t("monthly.expensesTotal")} value={money(data.expenses_total, true)} />
                </dl>
              </div>
              <div className="rounded-xl bg-navy-800 p-4 text-white">
                <div className="flex items-center justify-between gap-2 text-lg font-bold"><span>{t("monthly.netCash")}</span><span className="whitespace-nowrap tabular-nums" dir="ltr">{formatSarParts(data.net_cash, lang).amount} {formatSarParts(data.net_cash, lang).unit}</span></div>
                <p className="mt-1 text-xs text-white/70">{t("monthly.netHint")}</p>
              </div>
              <p className="text-xs text-slate-500">{t("monthly.days")}: {data.days_with_report} · {data.entries} {t("monthly.entries")}</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Row({ label, value, sub, strong }: { label: string; value: React.ReactNode; sub?: boolean; strong?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-2 py-1.5 ${sub ? "ps-4 text-slate-500" : ""} ${strong ? "font-bold" : ""}`}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>
  );
}
