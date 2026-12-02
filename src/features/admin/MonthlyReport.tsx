import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Printer } from "lucide-react";
import { ErrorBanner, Spinner } from "../../components/Feedback";
import { errorMessage, useI18n } from "../../i18n";
import { adminApi } from "../../services/admin";
import type { Category, Lang, MonthLine, MonthReport, MonthSection } from "../../types";
import { categoryName } from "../../utils/category";
import { formatInt, formatMonth, formatSarParts } from "../../utils/format";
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
                <h3 className="mb-2 font-bold text-navy-800">{t("monthly.cars")}</h3>
                <dl className="divide-y divide-slate-100 text-sm">
                  <Row label={t("monthly.carsTotal")} value={<b className="tabular-nums" dir="ltr">{formatInt(data.cars.total, lang)}</b>} />
                  <Row label={t("monthly.freeLarge")} value={<span className="tabular-nums" dir="ltr">{formatInt(data.cars.free_large, lang)}</span>} />
                  <Row label={t("monthly.freeSmall")} value={<span className="tabular-nums" dir="ltr">{formatInt(data.cars.free_small, lang)}</span>} />
                  <Row strong label={t("monthly.carsNet")} value={<b className="tabular-nums" dir="ltr">{formatInt(data.cars.net, lang)}</b>} />
                </dl>
              </div>
              <ExpenseSection title={t("monthly.cashExpenses")} sec={data.cash_expenses} nameOf={nameOf} lineName={lineName} money={money} lang={lang} tone="emerald" totalLabel={t("monthly.sectionTotal")} />
              <ExpenseSection title={t("monthly.cardExpenses")} sec={data.card_expenses} nameOf={nameOf} lineName={lineName} money={money} lang={lang} tone="blue" totalLabel={t("monthly.sectionTotal")} />
              <dl className="divide-y divide-slate-100 text-sm"><Row strong label={t("monthly.expensesTotal")} value={money(data.expenses_total, true)} /></dl>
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

function ExpenseSection({ title, sec, nameOf, lineName, money, lang, tone, totalLabel }: {
  title: string; sec: MonthSection; nameOf: (id: string) => string; lineName: (l: MonthLine) => string | null;
  money: (v: number, strong?: boolean) => React.ReactNode; lang: Lang; tone: "emerald" | "blue"; totalLabel: string;
}) {
  return (
    <div className={`rounded-xl border p-3 ${tone === "emerald" ? "border-emerald-200" : "border-blue-200"}`}>
      <h3 className={`mb-2 font-bold ${tone === "emerald" ? "text-emerald-800" : "text-blue-800"}`}>{title}</h3>
      <div className="space-y-3 text-sm">
        {sec.categories.map((c) => (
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
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-sm font-bold"><span>{totalLabel}</span>{money(sec.total, true)}</div>
    </div>
  );
}
