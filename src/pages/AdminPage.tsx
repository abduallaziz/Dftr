import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, ChevronLeft, ChevronRight, ClipboardList, Car, Menu, MoreHorizontal, Settings, X } from "lucide-react";
import LanguageSelector from "../components/LanguageSelector";
import { ErrorBanner, Spinner } from "../components/Feedback";
import AuditLog from "../features/admin/AuditLog";
import MonthlyReport from "../features/admin/MonthlyReport";
import SettingsPanel from "../features/admin/SettingsPanel";
import CountsTable from "../features/admin/CountsTable";
import CategoriesEditor from "../features/admin/CategoriesEditor";
import DayEditor from "../features/admin/DayEditor";
import ExpensesEditor from "../features/admin/ExpensesEditor";
import { errorMessage, useI18n } from "../i18n";
import { adminApi } from "../services/admin";
import type { AdminDay, DailyRow } from "../types";
import { addDays, riyadhToday } from "../utils/dates";
import { formatDate, formatSar } from "../utils/format";

type Tab = "records" | "monthly" | "counts" | "categories" | "audit" | "settings";
const TABS: Tab[] = ["records", "monthly", "counts", "categories", "audit", "settings"];

export default function AdminPage({ token }: { token: string }) {
  const { t, lang, dir } = useI18n();
  const localToday = useMemo(() => riyadhToday(), []);
  // The server decides the business day (it continues past midnight until the owner's cutoff hour).
  const [bizToday, setBizToday] = useState<string | null>(null);
  const today = bizToday ?? localToday;
  const [tab, setTab] = useState<Tab>("records");
  const [menuOpen, setMenuOpen] = useState(false);
  const [date, setDate] = useState(localToday);
  // The loaded data remembers its date and load count, so forms are rebuilt only when fresh data has arrived.
  const [loaded, setLoaded] = useState<{ date: string; rev: number; data: AdminDay } | null>(null);
  const [recent, setRecent] = useState<DailyRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;

  useEffect(() => {
    document.title = t("admin.title");
  }, [t]);

  // Learn the business day first, so the page opens directly on the right day (no flash, no double load).
  useEffect(() => {
    let live = true;
    adminApi
      .getSettings(token)
      .then((s) => {
        if (!live) return;
        const day = typeof s.business_today === "string" && s.business_today ? s.business_today : localToday;
        setDate(day);
        setBizToday(day);
      })
      .catch((e: unknown) => {
        if (!live) return;
        setError(errorMessage(t, e));
        setBizToday(localToday);
      });
    return () => {
      live = false;
    };
  }, [token, localToday, t]);

  useEffect(() => {
    if (bizToday === null) return;
    let live = true;
    setError(null);
    adminApi
      .day(token, date)
      .then((d) => live && setLoaded((p) => ({ date, rev: (p?.rev ?? 0) + 1, data: d })))
      .catch((e: unknown) => live && setError(errorMessage(t, e)));
    adminApi.days(token, addDays(today, -120), today).then((r) => live && setRecent(r.rows)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [token, date, today, version, t, bizToday]);

  const day = loaded && loaded.date === date ? loaded.data : null;

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  return (
    <div className={`min-h-screen ${tab === "monthly" ? "bg-rp-bg" : ""}`}>
    <div className="mx-auto max-w-5xl space-y-4 px-3 pb-28 pt-3 sm:px-4 lg:pb-16">
      <header className="no-print flex items-center justify-between gap-3 rounded-xl border border-rp-line bg-white px-3 py-2.5">
        <h1 className="flex min-w-0 items-center gap-2.5 text-lg font-bold">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rp-navy text-white"><Car className="h-6 w-6" aria-hidden /></span>
          <span className="truncate">{t("admin.brand")}</span>
        </h1>
        <button type="button" onClick={() => setMenuOpen(true)} aria-label={t("admin.menu")} className="rounded-lg border border-rp-line p-2.5"><Menu className="h-5 w-5" /></button>
      </header>

      <nav className="no-print hidden flex-wrap gap-2 lg:flex" role="tablist">
        {TABS.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${tab === k ? "bg-rp-navy text-white" : "border border-slate-200 bg-white"}`}>
            {t(`admin.tab${k[0]?.toUpperCase()}${k.slice(1)}`)}
          </button>
        ))}
      </nav>

      {menuOpen && (
        <div className="no-print fixed inset-0 z-50 bg-black/50" role="dialog" aria-modal="true" aria-label={t("admin.menu")} onClick={() => setMenuOpen(false)}>
          <aside className="h-full w-72 max-w-[85%] space-y-3 overflow-y-auto bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><span className="text-lg font-bold">{t("admin.title")}</span>
              <button type="button" onClick={() => setMenuOpen(false)} aria-label={t("admin.close")} className="rounded-lg border border-rp-line p-1.5"><X className="h-5 w-5" /></button></div>
            <ul className="space-y-1.5">
              {TABS.map((k) => (
                <li key={k}><button type="button" aria-current={tab === k} onClick={() => { setTab(k); setMenuOpen(false); }}
                  className={`w-full rounded-lg px-3 py-2.5 text-start font-medium ${tab === k ? "bg-rp-navy text-white" : "hover:bg-slate-100"}`}>{t(`admin.tab${k[0]?.toUpperCase()}${k.slice(1)}`)}</button></li>
              ))}
            </ul>
            <LanguageSelector />
          </aside>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={reload} />}

      {tab === "records" && (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
            <button type="button" onClick={() => setDate(addDays(date, -1))} aria-label={t("admin.prev")} className="rounded-lg border border-slate-200 p-2"><Prev className="h-5 w-5" /></button>
            <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
            <button type="button" disabled={date >= today} onClick={() => setDate(addDays(date, 1))} aria-label={t("admin.next")} className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"><Next className="h-5 w-5" /></button>
            <span className="font-semibold">{formatDate(date, lang, { weekday: true })}</span>
          </div>
          {recent.length > 0 && (
            <details className="rounded-xl border border-slate-200 bg-white p-3">
              <summary className="cursor-pointer text-sm font-semibold">{t("admin.recentDays")}</summary>
              <div className="mt-2 flex flex-wrap gap-2">
                {recent.map((r) => (
                  <button key={r.report_date} type="button" onClick={() => setDate(r.report_date)}
                    className={`rounded-lg border px-3 py-1.5 text-xs ${r.report_date === date ? "border-brand-600 bg-brand-50" : "border-slate-200"}`}>
                    {formatDate(r.report_date, lang)} · {formatSar(r.total_expenses, lang)}
                  </button>
                ))}
              </div>
            </details>
          )}
          {!day && !error && <Spinner />}
          {day && loaded && (
            <div key={`${loaded.date}:${loaded.rev}`} className="space-y-5">
              <DayEditor token={token} date={loaded.date} day={day} onChanged={reload} />
              <ExpensesEditor token={token} date={loaded.date} day={day} onChanged={reload} />
            </div>
          )}
        </>
      )}
      {tab === "monthly" && <MonthlyReport token={token} today={today} categories={day?.categories ?? loaded?.data.categories ?? []} />}
      {tab === "categories" && day && <CategoriesEditor token={token} categories={day.categories} onSaved={reload} />}
      {tab === "counts" && <CountsTable token={token} today={today} onOpenDay={(d) => { setDate(d); setTab("records"); }} />}
      {tab === "settings" && <SettingsPanel token={token} />}
      {tab === "audit" && <AuditLog key={version} token={token} categories={day?.categories ?? loaded?.data.categories ?? []} />}
    </div>

      <nav className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-rp-line bg-white px-2 pt-1.5 lg:hidden" style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }} aria-label={t("admin.menu")}>
        <ul className="mx-auto grid max-w-md grid-cols-5 gap-1">
          {([["records", ClipboardList, "admin.nav.records"], ["monthly", BarChart3, "admin.nav.reports"], ["counts", Car, "admin.nav.counts"], ["settings", Settings, "admin.nav.settings"]] as const).map(([k, Icon, label]) => (
            <li key={k}><button type="button" aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)}
              className={`flex w-full flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold ${tab === k ? "bg-rp-navy text-white" : "text-rp-navy"}`}><Icon className="h-5 w-5" aria-hidden />{t(label)}</button></li>
          ))}
          <li><button type="button" onClick={() => setMenuOpen(true)} className="flex w-full flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold text-rp-navy"><MoreHorizontal className="h-5 w-5" aria-hidden />{t("admin.nav.more")}</button></li>
        </ul>
      </nav>
    </div>
  );
}
