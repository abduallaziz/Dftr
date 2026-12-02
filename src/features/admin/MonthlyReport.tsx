import { useEffect, useState } from "react";
import { BarChart3, Banknote, CalendarDays, Car, ChevronLeft, ChevronRight, CreditCard, FileText, Gift, Landmark, Layers, Wallet } from "lucide-react";
import { ErrorBanner, Spinner } from "../../components/Feedback";
import { errorMessage, useI18n } from "../../i18n";
import { adminApi } from "../../services/admin";
import type { Category, Lang, MonthLine, MonthReport, MonthSection, Period } from "../../types";
import { categoryName } from "../../utils/category";
import { rangeFor, shiftAnchor } from "../../utils/dates";
import { formatDate, formatInt, formatMonth, formatSarParts } from "../../utils/format";
import { iconFor } from "../../utils/icons";
import { itemText } from "../../utils/item";

type P = Exclude<Period, "custom" | "weekly">;
const PERIODS: P[] = ["daily", "monthly", "yearly"];
type Money = (v: number, strong?: boolean) => React.ReactNode;

export default function MonthlyReport({ token, today, categories }: { token: string; today: string; categories: Category[] }) {
  const { t, lang, dir } = useI18n();
  const [period, setPeriod] = useState<P>("monthly");
  const [anchor, setAnchor] = useState(today);
  const [data, setData] = useState<MonthReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  const range = rangeFor(period, anchor);

  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    adminApi.periodReport(token, range.from, range.to).then((r) => live && setData(r)).catch((e: unknown) => live && setError(errorMessage(t, e)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, range.from, range.to, t, retry]);

  const label = period === "daily" ? formatDate(anchor, lang, { weekday: true }) : period === "monthly" ? formatMonth(anchor, lang) : anchor.slice(0, 4);
  const money: Money = (v, strong = false) => {
    const p = formatSarParts(v, lang);
    return <span className={`whitespace-nowrap tabular-nums ${strong ? "font-bold" : ""}`} dir="ltr">{p.amount} <small className="text-[0.7em] font-normal opacity-70">{p.unit}</small></span>;
  };
  const stack = (v: number, cls = ""): React.ReactNode => {
    const p = formatSarParts(v, lang);
    return <span className={`block text-center font-bold tabular-nums ${cls}`} dir="ltr"><span className="text-[13px] sm:text-xl">{p.amount}</span><small className="block text-[10px] font-normal opacity-70 sm:text-xs">{p.unit}</small></span>;
  };
  const nameOf = (id: string) => {
    const c = categories.find((x) => x.id === id);
    return c ? categoryName(c, lang) : id;
  };
  const iconOf = (id: string) => iconFor(categories.find((x) => x.id === id)?.icon ?? "");
  const lineName = (l: MonthLine): string | null => itemText(l, lang)?.text ?? null;

  const netCash = data ? data.income.cash - data.cash_expenses.total : 0;
  const netCard = data ? data.income.network - data.card_expenses.total : 0;
  const netAll = data ? data.income.total - data.expenses_total : 0;
  const empty = data && data.days_with_report === 0 && data.entries === 0;

  return (
    <section className="space-y-3" aria-label={t("monthly.title")}>
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-navy-800 text-white"><BarChart3 className="h-6 w-6" aria-hidden /></span>
        <div className="min-w-0">
          <h2 className="text-xl font-bold">{t("monthly.title")}</h2>
          <p className="text-xs text-slate-500 sm:text-sm">{t("monthly.subtitle")}</p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1" role="tablist">
        {PERIODS.map((p) => (
          <button key={p} type="button" role="tab" aria-selected={period === p} onClick={() => { setPeriod(p); setAnchor(today); }}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-sm font-semibold ${period === p ? "bg-navy-800 text-white" : "text-slate-700"}`}>
            <CalendarDays className="h-4 w-4" aria-hidden /> {t(`monthly.period.${p}`)}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setAnchor(shiftAnchor(period, anchor, -1))} aria-label={t("monthly.prev")} className="rounded-lg border border-slate-200 bg-white p-2.5"><Prev className="h-5 w-5" /></button>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 font-semibold"><CalendarDays className="h-4 w-4 shrink-0 text-slate-500" aria-hidden /> <span className="truncate">{label}</span></div>
        <button type="button" disabled={range.to >= today} onClick={() => setAnchor(shiftAnchor(period, anchor, 1))} aria-label={t("monthly.next")} className="rounded-lg border border-slate-200 bg-white p-2.5 disabled:opacity-40"><Next className="h-5 w-5" /></button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => setRetry((n) => n + 1)} />}
      {!data && !error && <Spinner />}
      {data && (empty ? <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">{t("monthly.empty")}</p> : (
        <div className="space-y-3" data-testid="month-report">
          <div className="grid grid-cols-4 gap-1.5 sm:gap-3">
            <Kpi dark icon={Landmark} label={t("monthly.overallNet")} value={stack(netAll)} />
            <Kpi icon={Wallet} tint="bg-emerald-50 text-emerald-700" label={t("monthly.incomeTotal")} value={stack(data.income.total, "text-emerald-700")} />
            <Kpi icon={Layers} tint="bg-red-50 text-red-600" label={t("monthly.expensesTotal")} value={stack(data.expenses_total, "text-red-600")} />
            <Kpi icon={Car} tint="bg-blue-50 text-blue-700" label={t("monthly.carsNet")} value={<b className="block text-[15px] tabular-nums sm:text-2xl" dir="ltr">{formatInt(data.cars.net, lang)}</b>} />
          </div>

          <div className="grid grid-cols-2 items-start gap-2 sm:gap-4">
            <Account icon={Banknote} tone="emerald" title={t("monthly.cashAccount")} incomeLabel={t("monthly.cashIncome")} income={money(data.income.cash, true)}
              expTitle={t("monthly.cashExpenseDetails")} expTotalLabel={t("monthly.cashExpensesTotal")} sec={data.cash_expenses} netLabel={t("monthly.netCashAcc")} net={money(netCash, true)}
              money={money} nameOf={nameOf} iconOf={iconOf} lineName={lineName} lang={lang} t={t} />
            <Account icon={CreditCard} tone="blue" title={t("monthly.cardAccount")} incomeLabel={t("monthly.cardIncome")} income={money(data.income.network, true)}
              breakdown={[["mada", t("admin.f.mada"), data.income.mada], ["visa", t("admin.f.visa"), data.income.visa], ["mastercard", t("admin.f.mastercard"), data.income.mastercard]]}
              expTitle={t("monthly.cardExpenseDetails")} expTotalLabel={t("monthly.cardExpensesTotal")} sec={data.card_expenses} netLabel={t("monthly.netCardAcc")} net={money(netCard, true)}
              money={money} nameOf={nameOf} iconOf={iconOf} lineName={lineName} lang={lang} t={t} />
          </div>

          <div className="grid grid-cols-2 items-start gap-2 sm:gap-4">
            <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-2 sm:p-4">
              <h3 className="mb-1 flex items-center justify-between gap-1.5 text-sm font-bold text-navy-800 sm:text-base"><span>{t("monthly.cars")}</span><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50"><Car className="h-4 w-4" aria-hidden /></span></h3>
              <dl className="divide-y divide-slate-100 text-[11px] sm:text-sm">
                <Row label={t("monthly.carsTotal")} value={<Num v={data.cars.total} lang={lang} />} />
                <Row label={t("monthly.freeLarge")} value={<Num v={data.cars.free_large} lang={lang} />} />
                <Row label={t("monthly.freeSmall")} value={<Num v={data.cars.free_small} lang={lang} />} />
                <Row hl label={<span className="flex items-center gap-1 text-blue-700"><Gift className="h-3.5 w-3.5" aria-hidden /> {t("monthly.freeTotal")}</span>} value={<Num v={data.cars.free_large + data.cars.free_small} lang={lang} />} />
                <Row label={t("monthly.carsNet")} value={<Num v={data.cars.net} lang={lang} />} />
              </dl>
            </div>
            <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-2 sm:p-4">
              <h3 className="mb-1 flex items-center justify-between gap-1.5 text-sm font-bold text-navy-800 sm:text-base"><span>{t("monthly.settlement")}</span><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50"><Landmark className="h-4 w-4" aria-hidden /></span></h3>
              <dl className="space-y-1.5 text-[11px] sm:text-sm">
                <div className="flex items-center justify-between gap-1 rounded-lg border border-slate-100 p-1.5"><dt className="text-slate-700">{t("monthly.cashAtWork")}</dt><dd>{money(netCash, true)}</dd></div>
                <div className="flex items-center justify-between gap-1 rounded-lg border border-slate-100 p-1.5"><dt className="text-slate-700">{t("monthly.cardAvailable")}</dt><dd>{money(netCard, true)}</dd></div>
              </dl>
            </div>
          </div>

          <div className="rounded-xl bg-navy-800 p-3 text-white sm:p-5">
            <div className="flex items-center gap-3">
              <span className="text-2xl font-bold sm:text-4xl">{money(netAll, true)}</span>
              <span className="h-10 w-px bg-white/25" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-base font-bold sm:text-lg"><span>{t("monthly.overallNet")}</span><BarChart3 className="h-6 w-6 shrink-0 text-white/80" aria-hidden /></div>
                <p className="mt-0.5 text-[10px] text-white/75 sm:text-xs" dir="auto">({t("monthly.incomeTotal")} {formatSarParts(data.income.total, lang).amount} − {t("monthly.expensesTotal")} {formatSarParts(data.expenses_total, lang).amount})</p>
              </div>
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}

const Num = ({ v, lang }: { v: number; lang: Lang }) => <b className="tabular-nums" dir="ltr">{formatInt(v, lang)}</b>;

function Kpi({ icon: Icon, label, value, dark, tint }: { icon: typeof Car; label: string; value: React.ReactNode; dark?: boolean; tint?: string }) {
  return (
    <div className={`flex min-w-0 flex-col items-center gap-0.5 rounded-xl border p-1.5 text-center sm:gap-1 sm:p-3 ${dark ? "border-navy-800 bg-navy-800 text-white" : "border-slate-200 bg-white"}`}>
      <span className={`flex h-7 w-7 items-center justify-center rounded-full ${dark ? "bg-white/15 text-white" : tint ?? ""}`}><Icon className="h-4 w-4" aria-hidden /></span>
      {value}
      <span className={`text-[10px] leading-tight sm:text-xs ${dark ? "text-white/85" : "text-slate-500"}`}>{label}</span>
    </div>
  );
}

function Brand({ id }: { id: string }) {
  if (id === "visa") return <span className="text-xs font-extrabold italic tracking-tight text-blue-800">VISA</span>;
  if (id === "mastercard") return <span className="relative inline-block h-4 w-6" aria-hidden><span className="absolute start-0 h-4 w-4 rounded-full bg-red-500" /><span className="absolute end-0 h-4 w-4 rounded-full bg-amber-400 opacity-90" /></span>;
  return <span className="rounded border border-slate-300 px-1 text-[9px] font-bold leading-4 text-sky-700" aria-hidden>mada</span>;
}

function Account({ icon: Icon, tone, title, incomeLabel, income, breakdown, expTitle, expTotalLabel, sec, netLabel, net, money, nameOf, iconOf, lineName, lang, t }: {
  icon: typeof Car; tone: "emerald" | "blue"; title: string; incomeLabel: string; income: React.ReactNode; breakdown?: [string, string, number][];
  expTitle: string; expTotalLabel: string; sec: MonthSection; netLabel: string; net: React.ReactNode; money: Money; nameOf: (id: string) => string;
  iconOf: (id: string) => typeof Car; lineName: (l: MonthLine) => string | null; lang: Lang; t: (k: string) => string;
}) {
  const c = tone === "emerald" ? { head: "text-emerald-800", chip: "bg-emerald-50", net: "bg-emerald-700" } : { head: "text-navy-800", chip: "bg-blue-50", net: "bg-navy-800" };
  return (
    <div className="min-w-0 space-y-2 rounded-xl border border-slate-200 bg-white p-2 sm:space-y-3 sm:p-4">
      <h3 className={`flex items-center justify-between gap-1.5 text-sm font-bold sm:text-lg ${c.head}`}><span>{title}</span><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${c.chip}`}><Icon className="h-4 w-4" aria-hidden /></span></h3>
      <div className="flex items-center justify-between gap-1 rounded-lg bg-emerald-50 px-2 py-1.5 text-[11px] font-semibold text-emerald-800 sm:px-3 sm:py-2 sm:text-base"><span>{incomeLabel}</span>{income}</div>
      {breakdown && (
        <dl className="divide-y divide-slate-100 text-[11px] sm:text-sm">
          {breakdown.map(([id, l, v]) => <Row key={id} label={<span className="flex items-center gap-1.5"><Brand id={id} /> {l}</span>} value={money(v)} />)}
        </dl>
      )}
      <div>
        <h4 className="mb-1 flex items-center justify-between gap-1 text-xs font-bold text-red-600 sm:text-sm"><span>{expTitle}</span><FileText className="h-4 w-4 shrink-0" aria-hidden /></h4>
        {sec.categories.length === 0 ? (
          <div className="flex flex-col items-center gap-1 rounded-lg border border-slate-100 bg-slate-50 p-3 text-center text-[11px] text-slate-400 sm:text-sm"><Wallet className="h-6 w-6" aria-hidden />{t("monthly.noExpenses")}</div>
        ) : (
          <div className="space-y-1.5 text-xs sm:text-sm">
            {sec.categories.map((cat) => {
              const CIcon = iconOf(cat.category_id);
              return (
                <div key={cat.category_id} className="rounded-lg border border-slate-100 p-1.5 sm:p-2">
                  <div className="flex items-center justify-between gap-1.5 font-semibold">
                    <span className="flex min-w-0 items-center gap-1.5"><CIcon className="h-4 w-4 shrink-0 text-blue-600" aria-hidden /> <span className="truncate">{nameOf(cat.category_id)}</span></span>
                    <span className="shrink-0">{money(cat.total, true)}</span>
                  </div>
                  <ul className="mt-0.5 space-y-0.5 text-slate-600">
                    {cat.lines.map((l, i) => (
                      <li key={i} className="flex flex-wrap items-center justify-between gap-x-2">
                        <span className="text-[11px] sm:text-xs" dir="auto">{lineName(l) ?? ""}</span>
                        <span className="whitespace-nowrap text-[10px] tabular-nums sm:text-xs" dir="ltr">{formatSarParts(l.amount, lang).amount} × {l.count} = {formatSarParts(l.total, lang).amount}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-1 rounded-lg bg-red-50 px-2 py-1.5 text-[11px] font-bold text-red-600 sm:px-3 sm:py-2 sm:text-sm"><span>{expTotalLabel}</span>{money(sec.total, true)}</div>
      <div className={`flex items-center justify-between gap-1 rounded-lg px-2 py-2 text-[11px] font-bold text-white sm:px-3 sm:py-2.5 sm:text-base ${c.net}`}><span>{netLabel}</span>{net}</div>
    </div>
  );
}

function Row({ label, value, hl }: { label: React.ReactNode; value: React.ReactNode; hl?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-1 py-1 sm:py-1.5 ${hl ? "-mx-1 rounded-md bg-blue-50 px-1" : ""}`}>
      <dt className="min-w-0">{label}</dt><dd className="shrink-0">{value}</dd>
    </div>
  );
}
