import { useEffect, useState } from "react";
import { BarChart3, Banknote, CalendarDays, Car, ChevronLeft, ChevronRight, CreditCard, FileText, Filter, Gift, Landmark, Layers, Printer, Trash2, Wallet } from "lucide-react";
import { ErrorBanner } from "../../components/Feedback";
import { errorMessage, useI18n } from "../../i18n";
import { adminApi } from "../../services/admin";
import type { Category, Lang, MonthLine, MonthReport, MonthSection, Period } from "../../types";
import { categoryName } from "../../utils/category";
import { rangeFor, shiftAnchor } from "../../utils/dates";
import { formatDate, formatInt, formatMonth, formatSarParts, formatTime } from "../../utils/format";
import { iconFor } from "../../utils/icons";
import { itemText } from "../../utils/item";
import FilterDialog from "./FilterDialog";
import TransferDialog from "./TransferDialog";

type P = Exclude<Period, "weekly">;
const TABS: Exclude<P, "custom">[] = ["daily", "monthly", "yearly"];
type Money = (v: number, strong?: boolean) => React.ReactNode;

export default function MonthlyReport({ token, today, categories }: { token: string; today: string; categories: Category[] }) {
  const { t, lang, dir } = useI18n();
  const [period, setPeriod] = useState<P>("monthly");
  const [anchor, setAnchor] = useState(today);
  const [custom, setCustom] = useState<{ from: string; to: string }>({ from: today, to: today });
  const [filterOpen, setFilterOpen] = useState(false);
  const [transfer, setTransfer] = useState<"one" | "all" | null>(null);
  const [data, setData] = useState<MonthReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rev, setRev] = useState(0);
  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  const range = period === "custom" ? custom : rangeFor(period, anchor);

  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    adminApi.periodReport(token, range.from, range.to).then((r) => {
      // A malformed or outdated server answer must show the error state, never crash the page or show partial numbers.
      if (!r || typeof r !== "object" || !r.income || !r.settlement || !r.cash_expenses || !r.card_expenses || !r.cars) throw new Error("bad_response");
      if (live) setData(r);
    }).catch((e: unknown) => live && setError(errorMessage(t, e)));
    return () => {
      live = false;
    };
  }, [token, range.from, range.to, t, rev]);

  const label =
    period === "daily" ? formatDate(anchor, lang, { weekday: true }) :
    period === "monthly" ? formatMonth(anchor, lang) :
    period === "yearly" ? anchor.slice(0, 4) : `${formatDate(custom.from, lang)} → ${formatDate(custom.to, lang)}`;

  const money: Money = (v, strong = false) => {
    const p = formatSarParts(v, lang);
    return <span className={`whitespace-nowrap tabular-nums ${strong ? "font-bold" : ""}`} dir="ltr">{p.amount} <small className="text-[0.7em] font-normal opacity-70">SAR</small></span>;
  };
  const stack = (v: number, cls = ""): React.ReactNode => {
    const p = formatSarParts(v, lang);
    return <span className={`block text-center font-bold tabular-nums ${cls}`} dir="ltr"><span className="text-[13px] sm:text-xl">{p.amount}</span><small className="block text-[10px] font-normal opacity-70 sm:text-xs">SAR</small></span>;
  };
  const nameOf = (id: string) => {
    const c = categories.find((x) => x.id === id);
    return c ? categoryName(c, lang) : id;
  };
  const iconOf = (id: string) => iconFor(categories.find((x) => x.id === id)?.icon ?? "");
  const lineName = (l: MonthLine): string | null => itemText(l, lang)?.text ?? null;

  const empty = data && data.days_with_report === 0 && data.entries === 0 && data.settlement.transfers.length === 0;
  const netCash = data ? data.income.cash - data.cash_expenses.total : 0;
  const netCard = data ? data.income.network - data.card_expenses.total : 0;
  const netAll = data ? data.income.total - data.expenses_total : 0;
  const s = data?.settlement;
  // Very large amounts do not fit four / two columns on a phone: stack instead of shrinking the text.
  const widest = data ? Math.max(...[data.income.total, data.income.cash, data.income.network, data.expenses_total, netAll, netCash, netCard, data.cash_expenses.total, data.card_expenses.total, s?.remaining_total ?? 0, s?.cash_balance ?? 0, s?.card_balance ?? 0].map((v) => formatSarParts(v, lang).amount.length)) : 0;
  const tight = widest > 11;
  const freeTotal = data ? data.cars.free_large + data.cars.free_small : 0;

  return (
    <section className="fin space-y-3 text-rp-text" aria-label={t("monthly.title")}>
      {/* Printed header (A4): shown only on paper. */}
      <div className="hidden print:block">
        <h1 className="text-xl font-bold">{t("admin.brand")} — {t("monthly.title")}</h1>
        <p className="text-sm text-rp-sub">{t("monthly.period")}: {label} · {t("monthly.preparedOn")}: {formatDate(today, lang)}</p>
      </div>

      <div className="no-print space-y-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rp-navy text-white"><BarChart3 className="h-6 w-6" aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold leading-tight">{t("monthly.title")}</h2>
            <p className="text-xs text-rp-sub sm:text-sm">{t("monthly.subtitle")}</p>
          </div>
          <button type="button" onClick={() => window.print()} aria-label={t("monthly.print")} className="rounded-lg border border-rp-line bg-white p-2.5"><Printer className="h-5 w-5" /></button>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-xl border border-rp-line bg-white p-1" role="tablist">
          {TABS.map((p) => (
            <button key={p} type="button" role="tab" aria-selected={period === p} onClick={() => { setPeriod(p); setAnchor(today); }}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-sm font-semibold ${period === p ? "bg-rp-navy text-white" : "text-rp-navy"}`}>
              <CalendarDays className="h-4 w-4" aria-hidden /> {t(`monthly.period.${p}`)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button type="button" disabled={period === "custom"} onClick={() => setAnchor(shiftAnchor(period as Exclude<P, "custom">, anchor, -1))} aria-label={t("monthly.prev")} className="rounded-lg border border-rp-line bg-white p-2.5 disabled:opacity-40"><Prev className="h-5 w-5" /></button>
          <div className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-lg border border-rp-line bg-white px-3 py-2.5 text-sm font-semibold sm:text-base"><CalendarDays className="h-4 w-4 shrink-0 text-rp-sub" aria-hidden /> <span className="truncate">{label}</span></div>
          <button type="button" disabled={period === "custom" || range.to >= today} onClick={() => setAnchor(shiftAnchor(period as Exclude<P, "custom">, anchor, 1))} aria-label={t("monthly.next")} className="rounded-lg border border-rp-line bg-white p-2.5 disabled:opacity-40"><Next className="h-5 w-5" /></button>
          <button type="button" onClick={() => setFilterOpen(true)} aria-pressed={period === "custom"}
            className={`flex items-center gap-1 rounded-lg border px-3 py-2.5 text-sm font-medium ${period === "custom" ? "border-rp-navy bg-rp-navy text-white" : "border-rp-line bg-white"}`}><Filter className="h-4 w-4" aria-hidden /> {t("monthly.filter")}</button>
        </div>
      </div>

      {error && <div className="no-print"><ErrorBanner message={error} onRetry={() => setRev((n) => n + 1)} /></div>}
      {!data && !error && <Skeleton />}
      {data && s && (empty ? <p className="rounded-xl border border-rp-line bg-white p-4 text-sm text-rp-sub">{t("monthly.emptyPeriod")}</p> : (
        <div className="space-y-3" data-testid="month-report">
          <div className={`grid gap-1.5 sm:grid-cols-4 sm:gap-3 ${tight ? "grid-cols-2" : "grid-cols-2 min-[360px]:grid-cols-4"}`}>
            <Kpi dark icon={Landmark} label={t("monthly.overallNet")} value={stack(netAll)} />
            <Kpi icon={Wallet} tint="bg-rp-incbg text-rp-inc" label={t("monthly.incomeTotal")} value={stack(data.income.total, "text-rp-inc")} />
            <Kpi icon={Layers} tint="bg-rp-expbg text-rp-exp" label={t("monthly.expensesTotal")} value={stack(data.expenses_total, "text-rp-exp")} />
            <Kpi icon={Car} tint="bg-rp-netbg text-rp-net" label={t("monthly.carsNet")} value={<b className="block text-[15px] tabular-nums text-rp-navy sm:text-2xl" dir="ltr">{formatInt(data.cars.net, lang)}</b>} />
          </div>

          {data.count_details && data.count_details.days_with_details === 0 && (
            <div className="print-keep min-w-0 rounded-xl border border-dashed border-rp-line bg-white p-2.5 sm:p-4" data-testid="count-details-empty">
              <h3 className="mb-1 flex items-center justify-between gap-1.5 text-sm font-bold text-rp-navy sm:text-base"><span>{t("monthly.countDetails")}</span><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rp-netbg"><Car className="h-4 w-4" aria-hidden /></span></h3>
              <p className="text-[11px] text-rp-sub sm:text-sm">{t("monthly.countDetailsEmpty", { all: formatInt(data.count_details.days_total, lang) })}</p>
            </div>
          )}
          {data.count_details && data.count_details.days_with_details > 0 && (
            <div className="print-keep min-w-0 rounded-xl border border-rp-line bg-white p-2.5 sm:p-4" data-testid="count-details">
              <h3 className="mb-1 flex items-center justify-between gap-1.5 text-sm font-bold text-rp-navy sm:text-base"><span>{t("monthly.countDetails")}</span><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rp-netbg"><Car className="h-4 w-4" aria-hidden /></span></h3>
              <div className="grid gap-3 text-[11px] sm:grid-cols-3 sm:text-sm">
                <dl className="divide-y divide-rp-line">
                  <div className="pb-1 text-[11px] font-semibold text-rp-sub">{t("monthly.bySize")}</div>
                  <Row label={t("accountant.large")} value={<Num v={data.count_details.large} lang={lang} />} />
                  <Row label={t("accountant.small")} value={<Num v={data.count_details.small} lang={lang} />} />
                  <Row hl="bg-rp-netbg" label={<b className="text-rp-navy">{t("monthly.countTotal")}</b>} value={<span className="text-rp-navy"><Num v={data.count_details.total} lang={lang} /></span>} />
                </dl>
                <dl className="divide-y divide-rp-line">
                  <div className="pb-1 text-[11px] font-semibold text-rp-sub">{t("monthly.byType")}</div>
                  {(["full", "exterior", "interior", "bestum", "bestum_full"] as const).map((k) => (
                    <Row key={k} label={<span>{t(`accountant.wash.${k}`)} <span className="text-rp-sub">({t("accountant.largeCount", { count: formatInt(data.count_details!.by_type[k].large, lang) })} · {t("accountant.smallCount", { count: formatInt(data.count_details!.by_type[k].small, lang) })})</span></span>} value={<Num v={data.count_details!.by_type[k].total} lang={lang} />} />
                  ))}
                </dl>
                <dl className="divide-y divide-rp-line">
                  <div className="pb-1 text-[11px] font-semibold text-rp-sub">{t("monthly.byPeriod")}</div>
                  {(["morning", "evening"] as const).map((p) => (
                    <Row key={p} label={<span>{t(`accountant.period.${p}`)} <span className="text-rp-sub">({t("accountant.largeCount", { count: formatInt(data.count_details!.by_period[p].large, lang) })} · {t("accountant.smallCount", { count: formatInt(data.count_details!.by_period[p].small, lang) })})</span></span>} value={<Num v={data.count_details!.by_period[p].total} lang={lang} />} />
                  ))}
                </dl>
              </div>
              <p className="mt-2 text-[11px] text-rp-sub" data-testid="count-details-days">{t("monthly.countDetailsDays", { with: formatInt(data.count_details.days_with_details, lang), all: formatInt(data.count_details.days_total, lang) })}</p>
            </div>
          )}

          <div className={`grid items-start gap-2 sm:grid-cols-2 sm:gap-4 ${tight ? "grid-cols-1" : "grid-cols-1 min-[360px]:grid-cols-2"}`}>
            <Account icon={Banknote} tone="cash" title={t("monthly.cashAccount")} incomeLabel={t("monthly.cashIncome")} income={money(data.income.cash, true)}
              expTitle={t("monthly.cashExpenseDetails")} expTotalLabel={t("monthly.cashExpensesTotal")} sec={data.cash_expenses} netLabel={t("monthly.netCashAcc")} net={money(netCash, true)}
              money={money} nameOf={nameOf} iconOf={iconOf} lineName={lineName} lang={lang} t={t} />
            <Account icon={CreditCard} tone="card" title={t("monthly.cardAccount")} incomeLabel={t("monthly.cardIncome")} income={money(data.income.network, true)}
              breakdown={[["mada", t("admin.f.mada"), data.income.mada], ["visa", t("admin.f.visa"), data.income.visa], ["mastercard", t("admin.f.mastercard"), data.income.mastercard]]}
              expTitle={t("monthly.cardExpenseDetails")} expTotalLabel={t("monthly.cardExpensesTotal")} sec={data.card_expenses} netLabel={t("monthly.netCardAcc")} net={money(netCard, true)}
              money={money} nameOf={nameOf} iconOf={iconOf} lineName={lineName} lang={lang} t={t} />
          </div>

          <div className={`grid items-start gap-2 sm:grid-cols-2 sm:gap-4 ${tight ? "grid-cols-1" : "grid-cols-1 min-[360px]:grid-cols-2"}`}>
            <div className="print-keep min-w-0 rounded-xl border border-rp-line bg-white p-2.5 sm:p-4">
              <h3 className="mb-1 flex items-center justify-between gap-1.5 text-sm font-bold text-rp-navy sm:text-base"><span>{t("monthly.cars")}</span><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rp-netbg"><Car className="h-4 w-4" aria-hidden /></span></h3>
              <dl className="divide-y divide-rp-line text-[11px] sm:text-sm">
                <Row label={t("monthly.carsTotal")} value={<Num v={data.cars.total} lang={lang} />} />
                <Row label={t("monthly.freeLarge")} value={<Num v={data.cars.free_large} lang={lang} />} />
                <Row label={t("monthly.freeSmall")} value={<Num v={data.cars.free_small} lang={lang} />} />
                <Row hl="bg-rp-free" label={<span className="flex items-center gap-1 text-rp-navy"><Gift className="h-3.5 w-3.5 shrink-0" aria-hidden /> {t("monthly.freeTotal")}</span>} value={<Num v={freeTotal} lang={lang} />} />
                <Row hl="bg-rp-netbg" label={<b className="text-rp-navy">{t("monthly.carsNet")}</b>} value={<span className="text-sm text-rp-navy sm:text-base"><Num v={data.cars.net} lang={lang} /></span>} />
              </dl>
              {data.cars.net < 0 && <p className="mt-1 rounded-md bg-rp-expbg p-1.5 text-[11px] text-rp-exp" role="alert">{t("monthly.negativeFree")}</p>}
            </div>

            <div className="print-keep min-w-0 rounded-xl border border-rp-line bg-white p-2.5 sm:p-4">
              <h3 className="mb-1 flex items-center justify-between gap-1.5 text-sm font-bold text-rp-navy sm:text-base"><span>{t("monthly.settlement")}</span><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rp-netbg"><Landmark className="h-4 w-4" aria-hidden /></span></h3>
              <dl className="space-y-1.5 text-[11px] sm:text-sm">
                <Box tone="bg-rp-incbg text-rp-inc" label={t("monthly.cashAtWork")} value={money(s.cash_balance, true)} />
                <Box tone="bg-rp-netbg text-rp-net" label={t("monthly.cardAvailable")} value={money(s.card_balance, true)} />
                <Box tone="bg-rp-incbg text-rp-inc" label={t("monthly.cashTransfers")} value={money(s.transferred_cash, true)} />
                <Box tone="bg-rp-incbg text-rp-inc" label={t("monthly.cardTransfers")} value={money(s.transferred_card, true)} />
                <Box tone="bg-rp-incbg text-rp-inc" label={t("monthly.transferTotal")} value={money(s.transferred_total, true)} />
                <Box tone="bg-rp-navy text-white" label={t("monthly.remainingTotal")} value={money(s.remaining_total, true)} />
              </dl>
              <div className="no-print mt-2 grid gap-1.5">
                <button type="button" onClick={() => setTransfer("one")} className="rounded-lg bg-rp-navy px-3 py-2 text-xs font-semibold text-white sm:text-sm">{t("transfer.record")}</button>
                <button type="button" onClick={() => setTransfer("all")} className="rounded-lg border border-rp-navy px-3 py-2 text-xs font-semibold text-rp-navy sm:text-sm">{t("transfer.all")}</button>
              </div>
              {s.transfers.length > 0 && (
                <details className="mt-2 text-[11px] sm:text-sm" open>
                  <summary className="cursor-pointer font-semibold text-rp-text">{t("transfer.list")}</summary>
                  <ul className="mt-1 divide-y divide-rp-line">
                    {s.transfers.map((x) => (
                      <li key={x.id} className="flex items-center justify-between gap-1 py-1">
                        <span className="min-w-0"><span className="font-medium">{t(x.source === "cash" ? "pay.cash" : "pay.card")}</span> <span className="text-rp-sub">{formatDate(x.transferred_at.slice(0, 10), lang)} {formatTime(x.transferred_at, lang)}{x.reference ? ` · ${x.reference}` : ""}</span></span>
                        <span className="flex shrink-0 items-center gap-1">{money(Number(x.amount), true)}
                          <button type="button" aria-label={t("transfer.delete")} className="no-print rounded p-1 text-rp-exp hover:bg-rp-expbg"
                            onClick={() => { if (window.confirm(t("transfer.confirmDelete"))) void adminApi.deleteTransfer(token, x.id).then(() => setRev((n) => n + 1)).catch((e: unknown) => setError(errorMessage(t, e))); }}><Trash2 className="h-3.5 w-3.5" /></button>
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <p className="mt-2 text-[10px] leading-snug text-rp-sub">{t("monthly.bookBalance")}</p>
            </div>
          </div>

          <div className="print-keep rounded-xl bg-rp-navy p-3 text-white sm:p-5">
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

      {filterOpen && <FilterDialog today={today} from={custom.from} to={custom.to} onClose={() => setFilterOpen(false)}
        onApply={(f, e) => { setCustom({ from: f, to: e }); setPeriod("custom"); setFilterOpen(false); }}
        onReset={() => { setPeriod("monthly"); setAnchor(today); setFilterOpen(false); }} />}
      {transfer && s && <TransferDialog token={token} s={s} mode={transfer} onClose={() => setTransfer(null)} onDone={() => { setTransfer(null); setRev((n) => n + 1); }} />}
    </section>
  );
}

const Num = ({ v, lang }: { v: number; lang: Lang }) => <b className="tabular-nums" dir="ltr">{formatInt(v, lang)}</b>;

function Skeleton() {
  return (
    <div className="no-print animate-pulse space-y-3" aria-busy="true">
      <div className="grid grid-cols-4 gap-1.5">{[0, 1, 2, 3].map((i) => <div key={i} className="h-24 rounded-xl bg-slate-200" />)}</div>
      <div className="grid grid-cols-2 gap-2"><div className="h-72 rounded-xl bg-slate-200" /><div className="h-72 rounded-xl bg-slate-200" /></div>
      <div className="grid grid-cols-2 gap-2"><div className="h-40 rounded-xl bg-slate-200" /><div className="h-40 rounded-xl bg-slate-200" /></div>
      <div className="h-20 rounded-xl bg-slate-300" />
    </div>
  );
}

function Kpi({ icon: Icon, label, value, dark, tint }: { icon: typeof Car; label: string; value: React.ReactNode; dark?: boolean; tint?: string }) {
  return (
    <div className={`print-keep flex min-w-0 flex-col items-center gap-0.5 rounded-xl border p-1.5 text-center sm:gap-1 sm:p-3 ${dark ? "border-rp-dark bg-rp-navy text-white" : "border-rp-line bg-white"}`}>
      <span className={`flex h-7 w-7 items-center justify-center rounded-full ${dark ? "bg-white/15 text-white" : tint ?? ""}`}><Icon className="h-4 w-4" aria-hidden /></span>
      {value}
      <span className={`text-[10px] leading-tight sm:text-xs ${dark ? "text-white/85" : "text-rp-sub"}`}>{label}</span>
    </div>
  );
}

function Brand({ id }: { id: string }) {
  if (id === "visa") return <span className="text-xs font-extrabold italic tracking-tight text-blue-800">VISA</span>;
  if (id === "mastercard") return <span className="relative inline-block h-4 w-6" aria-hidden><span className="absolute start-0 h-4 w-4 rounded-full bg-red-500" /><span className="absolute end-0 h-4 w-4 rounded-full bg-amber-400 opacity-90" /></span>;
  return <span className="rounded border border-slate-300 px-1 text-[9px] font-bold leading-4 text-sky-700" aria-hidden>mada</span>;
}

function Account({ icon: Icon, tone, title, incomeLabel, income, breakdown, expTitle, expTotalLabel, sec, netLabel, net, money, nameOf, iconOf, lineName, lang, t }: {
  icon: typeof Car; tone: "cash" | "card"; title: string; incomeLabel: string; income: React.ReactNode; breakdown?: [string, string, number][];
  expTitle: string; expTotalLabel: string; sec: MonthSection; netLabel: string; net: React.ReactNode; money: Money; nameOf: (id: string) => string;
  iconOf: (id: string) => typeof Car; lineName: (l: MonthLine) => string | null; lang: Lang; t: (k: string) => string;
}) {
  const c = tone === "cash" ? { head: "text-rp-cashnet", chip: "bg-rp-incbg", net: "bg-rp-cashnet" } : { head: "text-rp-net", chip: "bg-rp-netbg", net: "bg-rp-navy" };
  return (
    <div className="print-keep min-w-0 space-y-2 rounded-xl border border-rp-line bg-white p-2 sm:space-y-3 sm:p-4">
      <h3 className={`flex items-center justify-between gap-1.5 text-sm font-bold sm:text-lg ${c.head}`}><span>{title}</span><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${c.chip}`}><Icon className="h-4 w-4" aria-hidden /></span></h3>
      <div className="flex items-center justify-between gap-1 rounded-lg bg-rp-incbg px-2 py-1.5 text-[11px] font-semibold text-rp-inc sm:px-3 sm:py-2 sm:text-base"><span>{incomeLabel}</span>{income}</div>
      {breakdown && (
        <dl className="divide-y divide-rp-line text-[11px] sm:text-sm">
          {breakdown.map(([id, l, v]) => <Row key={id} label={<span className="flex items-center gap-1.5"><Brand id={id} /> {l}</span>} value={money(v)} />)}
        </dl>
      )}
      <div>
        <h4 className="mb-1 flex items-center justify-between gap-1 text-xs font-bold text-rp-exp sm:text-sm"><span>{expTitle}</span><FileText className="h-4 w-4 shrink-0" aria-hidden /></h4>
        {sec.categories.length === 0 ? (
          <div className="flex flex-col items-center gap-1 rounded-lg border border-rp-line bg-slate-50 p-3 text-center text-[11px] text-slate-400 sm:text-sm"><Wallet className="h-6 w-6" aria-hidden />{t("monthly.noExpenses")}</div>
        ) : (
          <div className="space-y-1.5 text-xs sm:text-sm">
            {sec.categories.map((cat) => {
              const CIcon = iconOf(cat.category_id);
              return (
                <div key={cat.category_id} className="rounded-lg border border-rp-line p-1.5 sm:p-2">
                  <div className="flex items-center justify-between gap-1.5 font-semibold">
                    <span className="flex min-w-0 items-center gap-1.5"><CIcon className="h-4 w-4 shrink-0 text-rp-net" aria-hidden /> <span className="truncate">{nameOf(cat.category_id)}</span></span>
                    <span className="shrink-0">{money(cat.total, true)}</span>
                  </div>
                  <ul className="mt-0.5 space-y-0.5 text-rp-sub">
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
      <div className="flex items-center justify-between gap-1 rounded-lg bg-rp-expbg px-2 py-1.5 text-[11px] font-bold text-rp-exp sm:px-3 sm:py-2 sm:text-sm"><span>{expTotalLabel}</span>{money(sec.total, true)}</div>
      <div className={`flex items-center justify-between gap-1 rounded-lg px-2 py-2 text-[11px] font-bold text-white sm:px-3 sm:py-2.5 sm:text-base ${c.net}`}><span>{netLabel}</span>{net}</div>
    </div>
  );
}

function Box({ label, value, tone }: { label: string; value: React.ReactNode; tone: string }) {
  return <div className={`flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 ${tone}`}><dt className="min-w-0 font-medium">{label}</dt><dd className="shrink-0">{value}</dd></div>;
}

function Row({ label, value, hl }: { label: React.ReactNode; value: React.ReactNode; hl?: string }) {
  return (
    <div className={`flex items-center justify-between gap-1 py-1 sm:py-1.5 ${hl ? `-mx-1 rounded-md px-1 ${hl}` : ""}`}>
      <dt className="min-w-0">{label}</dt><dd className="shrink-0">{value}</dd>
    </div>
  );
}
