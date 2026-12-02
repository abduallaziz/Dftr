import { useEffect, useState } from "react";
import { Banknote, ChevronLeft, ChevronRight, Car, CreditCard, Gift, Printer, TrendingUp, Wallet, Layers } from "lucide-react";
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

type Money = (v: number, strong?: boolean) => React.ReactNode;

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

  const money: Money = (v, strong = false) => {
    const p = formatSarParts(v, lang);
    return <span className={`whitespace-nowrap tabular-nums ${strong ? "font-bold" : ""}`} dir="ltr">{p.amount} <small className="text-[0.7em] font-normal opacity-70">{p.unit}</small></span>;
  };
  const nameOf = (id: string) => {
    const c = categories.find((x) => x.id === id);
    return c ? categoryName(c, lang) : id;
  };
  const lineName = (l: MonthLine): string | null => itemText(l, lang)?.text ?? null;

  const empty = data && data.days_with_report === 0 && data.entries === 0;
  const netCash = data ? data.income.cash - data.cash_expenses.total : 0;
  const netCard = data ? data.income.network - data.card_expenses.total : 0;
  const netAll = data ? data.income.total - data.expenses_total : 0;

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
        <div className="space-y-4" data-testid="month-report">
          <h2 className="text-xl font-bold">{t("monthly.title")} · {formatMonth(`${data.month}-01`, lang)}</h2>
          {empty ? <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">{t("monthly.empty")}</p> : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Kpi icon={Car} label={t("monthly.carsNet")} value={<b className="text-2xl tabular-nums" dir="ltr">{formatInt(data.cars.net, lang)}</b>} />
                <Kpi icon={Layers} label={t("monthly.expensesTotal")} value={<span className="text-xl text-red-700">{money(data.expenses_total, true)}</span>} />
                <Kpi icon={Wallet} label={t("monthly.incomeTotal")} value={<span className="text-xl text-emerald-700">{money(data.income.total, true)}</span>} />
                <Kpi dark icon={TrendingUp} label={t("monthly.overallNet")} value={<span className="text-xl">{money(netAll, true)}</span>} />
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Account icon={Banknote} tone="emerald" title={t("monthly.cashAccount")} incomeLabel={t("monthly.cashIncome")} income={money(data.income.cash, true)}
                  sec={data.cash_expenses} netLabel={t("monthly.netCashAcc")} net={money(netCash, true)} money={money} nameOf={nameOf} lineName={lineName} lang={lang} t={t} />
                <Account icon={CreditCard} tone="blue" title={t("monthly.cardAccount")} incomeLabel={t("monthly.cardIncome")} income={money(data.income.network, true)}
                  breakdown={[[t("admin.f.mada"), data.income.mada], [t("admin.f.visa"), data.income.visa], [t("admin.f.mastercard"), data.income.mastercard]]}
                  sec={data.card_expenses} netLabel={t("monthly.netCardAcc")} net={money(netCard, true)} money={money} nameOf={nameOf} lineName={lineName} lang={lang} t={t} />
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="mb-2 flex items-center gap-2 font-bold text-navy-800"><Car className="h-5 w-5" aria-hidden /> {t("monthly.cars")}</h3>
                <dl className="divide-y divide-slate-100 text-sm">
                  <Row label={t("monthly.carsTotal")} value={<Num v={data.cars.total} lang={lang} />} />
                  <Row label={t("monthly.freeLarge")} value={<Num v={data.cars.free_large} lang={lang} />} />
                  <Row label={t("monthly.freeSmall")} value={<Num v={data.cars.free_small} lang={lang} />} />
                  <Row hl label={<span className="flex items-center gap-1"><Gift className="h-4 w-4" aria-hidden /> {t("monthly.freeTotal")}</span>} value={<Num v={data.cars.free_large + data.cars.free_small} lang={lang} />} />
                  <Row strong label={t("monthly.carsNet")} value={<Num v={data.cars.net} lang={lang} />} />
                </dl>
              </div>

              <div className="rounded-xl bg-navy-800 p-5 text-white">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-lg font-bold">{t("monthly.overallNet")}<p className="mt-0.5 text-xs font-normal text-white/70">{t("monthly.formula")}</p></div>
                  <span className="text-2xl">{money(netAll, true)}</span>
                </div>
              </div>
              <p className="text-xs text-slate-500">{t("monthly.days")}: {data.days_with_report} · {data.entries} {t("monthly.entries")}</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}

const Num = ({ v, lang }: { v: number; lang: Lang }) => <b className="tabular-nums" dir="ltr">{formatInt(v, lang)}</b>;

function Kpi({ icon: Icon, label, value, dark }: { icon: typeof Car; label: string; value: React.ReactNode; dark?: boolean }) {
  return (
    <div className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-center ${dark ? "border-navy-800 bg-navy-800 text-white" : "border-slate-200 bg-white"}`}>
      <Icon className={`h-5 w-5 ${dark ? "text-white/80" : "text-slate-500"}`} aria-hidden />
      {value}
      <span className={`text-xs ${dark ? "text-white/80" : "text-slate-500"}`}>{label}</span>
    </div>
  );
}

function Account({ icon: Icon, tone, title, incomeLabel, income, breakdown, sec, netLabel, net, money, nameOf, lineName, lang, t }: {
  icon: typeof Car; tone: "emerald" | "blue"; title: string; incomeLabel: string; income: React.ReactNode; breakdown?: [string, number][];
  sec: MonthSection; netLabel: string; net: React.ReactNode; money: Money; nameOf: (id: string) => string; lineName: (l: MonthLine) => string | null; lang: Lang;
  t: (k: string) => string;
}) {
  const c = tone === "emerald" ? { head: "text-emerald-800", box: "bg-emerald-50 text-emerald-800", net: "bg-emerald-700" } : { head: "text-blue-800", box: "bg-blue-50 text-blue-800", net: "bg-blue-700" };
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className={`flex items-center gap-2 text-lg font-bold ${c.head}`}><Icon className="h-5 w-5" aria-hidden /> {title}</h3>
      <div className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 font-semibold ${c.box}`}><span>{incomeLabel}</span>{income}</div>
      {breakdown && (
        <dl className="divide-y divide-slate-100 text-sm">
          {breakdown.map(([l, v]) => <Row key={l} label={l} value={money(v)} />)}
        </dl>
      )}
      <div>
        <h4 className="mb-1 text-sm font-bold text-red-700">{t("monthly.expenseDetails")}</h4>
        {sec.categories.length === 0 ? <p className="rounded-lg bg-slate-50 p-3 text-center text-sm text-slate-400">{t("monthly.noExpenses")}</p> : (
          <div className="space-y-2 text-sm">
            {sec.categories.map((cat) => (
              <div key={cat.category_id} className="rounded-lg border border-slate-100 p-2">
                <div className="flex items-center justify-between gap-2 font-semibold"><span>{nameOf(cat.category_id)}</span>{money(cat.total, true)}</div>
                <ul className="mt-1 space-y-0.5 text-slate-600">
                  {cat.lines.map((l, i) => (
                    <li key={i} className="flex items-center justify-between gap-2">
                      <span dir="auto">{lineName(l) ?? ""}</span>
                      <span className="whitespace-nowrap text-xs tabular-nums" dir="ltr">{formatSarParts(l.amount, lang).amount} × {l.count} = {formatSarParts(l.total, lang).amount}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-bold text-red-700"><span>{t("monthly.sectionTotal")}</span>{money(sec.total, true)}</div>
      <div className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 font-bold text-white ${c.net}`}><span>{netLabel}</span>{net}</div>
    </div>
  );
}

function Row({ label, value, sub, strong, hl }: { label: React.ReactNode; value: React.ReactNode; sub?: boolean; strong?: boolean; hl?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-2 py-1.5 ${sub ? "ps-4 text-slate-500" : ""} ${strong ? "font-bold" : ""} ${hl ? "-mx-2 rounded-md bg-slate-50 px-2" : ""}`}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>
  );
}
