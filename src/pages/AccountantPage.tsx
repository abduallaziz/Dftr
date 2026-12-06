import { useEffect, useMemo, useState } from "react";
import { BarChart3, ClipboardList, Eye, RefreshCw, X } from "lucide-react";
import LanguageSelector from "../components/LanguageSelector";
import Pagination from "../components/Pagination";
import { ErrorBanner, Spinner } from "../components/Feedback";
import CarsRecorder from "../features/accountant/CarsRecorder";
import FilterBar from "../features/accountant/FilterBar";
import DailyTable from "../features/reports/DailyTable";
import SummaryCards from "../features/reports/SummaryCards";
import { PAGE_SIZE, useAccountantData } from "../hooks/useAccountantData";
import { errorMessage, useI18n } from "../i18n";
import { accountantApi } from "../services/accountant";
import { ApiError } from "../services/api";
import type { DateRange, Period } from "../types";
import { rangeFor, riyadhToday, shiftAnchor } from "../utils/dates";
import { formatInt, formatTime } from "../utils/format";
import InvalidLinkPage from "./InvalidLinkPage";

export default function AccountantPage({ token }: { token: string }) {
  const { t, lang } = useI18n();
  useEffect(() => {
    document.title = t("app.accountantTitle");
  }, [t]);
  const localToday = useMemo(() => riyadhToday(), []);
  const [businessToday, setBusinessToday] = useState<string | null>(null);
  const today = businessToday ?? localToday;
  const [period, setPeriod] = useState<Period>("daily");
  const [anchor, setAnchor] = useState(localToday);
  const [custom, setCustom] = useState<DateRange>(() => rangeFor("monthly", localToday));
  const [sort, setSort] = useState<"date" | "amount">("date");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [preset, setPreset] = useState<{ date: string; nonce: number } | null>(null);
  // The camera counter mostly just counts: the counting page is the default, reports are one tap away.
  const [view, setView] = useState<"count" | "reports">("count");
  const [menuOpen, setMenuOpen] = useState(false);

  const range = period === "custom" ? custom : rangeFor(period, anchor);
  const rangeInvalid = range.from > range.to;
  const [initError, setInitError] = useState<unknown>(null);
  // Learn the server's business day BEFORE loading any data (it continues past midnight until the owner's cutoff hour),
  // so the page never flashes the wrong day or loads twice.
  useEffect(() => {
    let live = true;
    accountantApi
      .settings(token)
      .then((s) => {
        if (!live) return;
        const day = typeof s.today === "string" && s.today ? s.today : localToday;
        setAnchor(day);
        setCustom(rangeFor("monthly", day));
        setBusinessToday(day);
      })
      .catch((e: unknown) => {
        if (!live) return;
        if (e instanceof ApiError && e.code === "unauthorized") setInitError(e);
        else setBusinessToday(localToday); // fall back to the calendar day
      });
    return () => {
      live = false;
    };
  }, [token, localToday]);

  const { showPayments, categories, summary, otherItems, daily, loading, error, lastUpdated, connected, reload } = useAccountantData(
    token,
    { range, sort, dir, page },
    !rangeInvalid && businessToday !== null,
  );

  // Re-read the stored count whenever fresh report data arrives (e.g. the owner changed it).
  useEffect(() => {
    setRefreshKey((k) => k + 1);
  }, [daily]);

  if ((error instanceof ApiError && error.code === "unauthorized") || initError) return <InvalidLinkPage />;

  const pages = daily ? Math.max(1, Math.ceil(daily.total_count / PAGE_SIZE)) : 1;

  if (view === "count") {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#E8F0FB] via-[#F4F8FD] to-[#E8F0FB]">
        <div className="mx-auto max-w-3xl px-3 pt-4 sm:px-4 sm:pt-6 lg:max-w-xl lg:pt-5">
          {businessToday === null ? (
            <Spinner />
          ) : (
            <CarsRecorder key={today} token={token} today={today} preset={preset} refreshKey={refreshKey} onSaved={() => void reload()} onMenu={() => setMenuOpen(true)} />
          )}
        </div>
        {menuOpen && (
          <div className="fixed inset-0 z-50 bg-black/50" role="dialog" aria-modal="true" aria-label={t("accountant.menu")} onClick={() => setMenuOpen(false)}>
            <aside className="ms-auto h-full w-80 max-w-[88%] space-y-4 overflow-y-auto bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <span className="text-lg font-extrabold">{t("accountant.menu")}</span>
                <button type="button" onClick={() => setMenuOpen(false)} aria-label={t("admin.close")} className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200"><X className="h-5 w-5" /></button>
              </div>
              <button type="button" onClick={() => { setView("reports"); setMenuOpen(false); }} className="flex w-full items-center gap-3 rounded-xl bg-navy-800 px-4 py-3.5 text-start text-base font-bold text-white">
                <ClipboardList className="h-5 w-5" aria-hidden /> {t("accountant.viewReports")}
              </button>
              <button type="button" onClick={() => void reload()} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 px-4 py-3.5 text-start text-base font-medium">
                <RefreshCw className="h-5 w-5" aria-hidden /> {t("accountant.refresh")}
              </button>
              <LanguageSelector />
            </aside>
          </div>
        )}
      </div>
    );
  }

  function onSort(field: "date" | "amount") {
    if (field === sort) setDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(field);
      setDir("desc");
    }
    setPage(0);
  }

  return (
    <div className="mx-auto min-h-screen max-w-7xl space-y-5 px-4 pb-16 pt-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-800 text-white">
            <BarChart3 className="h-6 w-6" aria-hidden />
          </span>
          <div>
            <h1 className="text-2xl font-bold">{t("app.accountantTitle")}</h1>
            <p className="flex items-center gap-1 text-xs text-slate-500"><Eye className="h-3 w-3" aria-hidden /> {t("accountant.readOnly")}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lastUpdated && (
            <span className={`flex items-center gap-1.5 text-xs ${connected ? "text-slate-500" : "font-semibold text-red-700"}`} role="status" data-connected={connected}>
              <span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-500" : "bg-red-600"}`} aria-hidden />
              {t(connected ? "accountant.liveUpdated" : "accountant.connectionLost", { time: formatTime(lastUpdated.toISOString(), lang) })}
            </span>
          )}
          <button type="button" onClick={() => void reload()} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> {t("accountant.refresh")}
          </button>
          <LanguageSelector />
        </div>
      </header>

      <div className="flex gap-2" role="tablist">
        {(["count", "reports"] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}
            className={`flex-1 rounded-xl px-4 py-3 text-base font-bold ${view === v ? "bg-navy-800 text-white" : "border border-slate-200 bg-white"}`}>
            {t(v === "count" ? "accountant.viewCount" : "accountant.viewReports")}
          </button>
        ))}
      </div>

      {businessToday !== null && (
        <FilterBar
          period={period}
          range={range}
          anchor={anchor}
          rangeInvalid={rangeInvalid}
          onPeriod={(p) => {
            if (p === "custom") setCustom(range);
            setPeriod(p);
            setPage(0);
          }}
          onShift={(d) => {
            if (period !== "custom") setAnchor((a) => shiftAnchor(period, a, d));
            setPage(0);
          }}
          onToday={() => {
            setAnchor(today);
            setPage(0);
          }}
          onCustom={(r) => {
            setCustom(r);
            setPage(0);
          }}
        />
      )}

      {error !== null && <ErrorBanner message={errorMessage(t, error)} onRetry={() => void reload()} />}
      {(businessToday === null || (loading && !summary)) && !error && <Spinner />}

      {summary && (
        <div className={loading ? "opacity-60 transition-opacity" : ""} aria-busy={loading}>
          <SummaryCards summary={summary} categories={categories} showPayments={showPayments} range={range} otherItems={otherItems} />
        </div>
      )}

      {daily && (
        <section className={`space-y-3 ${loading ? "opacity-60" : ""}`}>
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-bold">{t("accountant.reportsTitle")}</h2>
            <span className="text-sm text-slate-500">{t("accountant.showing", { count: formatInt(daily.total_count, lang) })}</span>
          </div>
          {daily.rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">
              {t("accountant.empty")}
            </div>
          ) : (
            <DailyTable otherItems={otherItems} token={token} rows={daily.rows} categories={categories} sort={sort} dir={dir} onSort={onSort} showPayments={showPayments} onEditTotal={(date) => { setPreset({ date, nonce: Date.now() }); setView("count"); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
          )}
          <Pagination page={page} pages={pages} onPage={setPage} />
        </section>
      )}
    </div>
  );
}
