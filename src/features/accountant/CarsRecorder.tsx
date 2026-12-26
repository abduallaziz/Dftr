import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Armchair, Calculator, CalendarDays, Car, CarFront, Check, ChevronLeft, ChevronRight, ClipboardList, Copy, Droplet, Droplets, FileText, Lock, Menu, Minus, Moon, Pencil, Plus, Sparkles, Sun, TriangleAlert, Wrench, X, type LucideIcon } from "lucide-react";
import { ErrorBanner } from "../../components/Feedback";
import { errorMessage, useI18n } from "../../i18n";
import { addDays } from "../../utils/dates";
import { buildCountSummary } from "../../utils/countSummary";
import { formatDate, formatInt } from "../../utils/format";
import { accountantApi } from "../../services/accountant";
import { DAY_PERIODS, emptyBreakdown, WASH_TYPES, type Breakdown, type DayPeriod, type WashCounts, type WashType } from "../../types";

interface Props {
  token: string;
  today: string;
  preset: { date: string; nonce: number } | null;
  /** Bumps when data elsewhere on the page was reloaded (e.g. the owner edited the count). */
  refreshKey: number;
  onSaved: () => void;
  /** Opens the page menu (reports, language, refresh). */
  onMenu?: () => void;
}

const MAX_TOTAL = 10000;
const MAX_NOTES = 30;
const MAX_NOTE_LEN = 200;
const ICONS: Record<WashType, LucideIcon> = { full: CarFront, exterior: Car, interior: Armchair, bestum: Wrench, bestum_full: Wrench };
const SIZES = ["large", "small"] as const;
type Size = (typeof SIZES)[number];

// Spacing scale used on this page (Tailwind): 1 = 4px, 2 = 8px, 3 = 12px, 4 = 16px. Cards: rounded-2xl; buttons/inputs: rounded-xl.
const ROW = "grid grid-cols-[minmax(78px,1.1fr)_1fr_1fr] items-center gap-2 sm:grid-cols-[1.2fr_1fr_1fr] sm:gap-3";
const CARD = "rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4 lg:p-3";

const draftKey = (date: string) => `dftr.count3.${date}`;
const okCount = (n: unknown): number => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= MAX_TOTAL ? n : 0);

function readCounts(v: unknown): WashCounts {
  const out = emptyBreakdown().morning;
  if (typeof v === "object" && v !== null) {
    for (const k of WASH_TYPES) {
      const cell = (v as Record<string, { large?: unknown; small?: unknown } | undefined>)[k];
      out[k] = { large: okCount(cell?.large), small: okCount(cell?.small) };
    }
  }
  return out;
}
function readBreakdown(v: unknown): Breakdown {
  const o = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  return { morning: readCounts(o.morning), evening: readCounts(o.evening) };
}
function readDraft(date: string): { bd: Breakdown; notes: string[] } {
  try {
    const v = JSON.parse(localStorage.getItem(draftKey(date)) ?? "null") as { bd?: unknown; notes?: unknown } | null;
    const notes = Array.isArray(v?.notes) ? v.notes.filter((n): n is string => typeof n === "string" && n.length > 0 && n.length <= MAX_NOTE_LEN).slice(0, MAX_NOTES) : [];
    return { bd: readBreakdown(v?.bd), notes };
  } catch {
    return { bd: emptyBreakdown(), notes: [] }; // unreadable draft: start empty
  }
}
function writeDraft(date: string, bd: Breakdown, notes: string[]) {
  try {
    localStorage.setItem(draftKey(date), JSON.stringify({ bd, notes }));
  } catch { /* storage unavailable: counting still works, it just is not remembered */ }
}
function clearDraft(date: string) {
  try {
    localStorage.removeItem(draftKey(date));
  } catch { /* ignore */ }
}

const sumCounts = (c: WashCounts) => {
  let large = 0;
  let small = 0;
  for (const k of WASH_TYPES) {
    large += c[k].large;
    small += c[k].small;
  }
  return { large, small, total: large + small };
};
const sumDay = (b: Breakdown) => {
  const m = sumCounts(b.morning);
  const e = sumCounts(b.evening);
  return { large: m.large + e.large, small: m.small + e.small, total: m.total + e.total };
};

/** The period a counter is most likely working in right now (Riyadh time): before 15:00 = morning. */
function currentPeriod(): DayPeriod {
  try {
    const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Riyadh", hour: "numeric", hourCycle: "h23" }).format(new Date()));
    return h < 15 ? "morning" : "evening";
  } catch {
    return "morning";
  }
}

/** Notes read better one sentence per line. */
function Lines({ text }: { text: string }) {
  return (
    <div className="space-y-1.5">
      {text.split(/(?<=[.。।])\s+/).filter(Boolean).map((line, i) => <p key={i}>{line}</p>)}
    </div>
  );
}

export default function CarsRecorder({ token, today, preset, refreshKey, onSaved, onMenu }: Props) {
  const { t, lang, dir } = useI18n();
  const [date, setDate] = useState(today);
  const [period, setPeriod] = useState<DayPeriod>(currentPeriod);
  const [bd, setBd] = useState<Breakdown>(emptyBreakdown);
  const [notes, setNotes] = useState<string[]>([]);
  const [noteText, setNoteText] = useState("");
  const [saved, setSaved] = useState<{ total: number; large: number | null; small: number | null; hasBreakdown: boolean } | null>(null);
  const [locked, setLocked] = useState(false);
  const [employeeCount, setEmployeeCount] = useState<number | null>(null);
  const [free, setFree] = useState<{ large: number; small: number } | null>(null);
  const [confirmedAt, setConfirmedAt] = useState<string | null>(null);
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = useRef(false); // the counter is working: a background refresh must not overwrite it
  const inflight = useRef(false); // synchronous guard against a double tap on "confirm"

  useEffect(() => {
    if (preset) {
      dirty.current = false;
      setDate(preset.date);
    }
  }, [preset]);

  // Always show what is actually stored for this day (including values corrected by the owner).
  // silent = background refresh: never blank or disable the controls (that would interrupt counting) and ignore failures.
  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const r = await accountantApi.myTotal(token, date);
      setSaved(r.total_cars === null ? null : { total: r.total_cars, large: r.large_cars, small: r.small_cars, hasBreakdown: r.breakdown != null });
      setLocked(r.locked);
      setEmployeeCount(r.employee_total_cars);
      setFree(r.locked && r.free_large != null && r.free_small != null ? { large: r.free_large, small: r.free_small } : null);
      setConfirmedAt(r.locked ? r.confirmed_at : null);
      if (r.locked) {
        setBd(readBreakdown(r.breakdown));
        setNotes(Array.isArray(r.notes) ? r.notes : []);
      } else if (!dirty.current) {
        const d = readDraft(date);
        setBd(d.bd);
        setNotes(d.notes);
      }
    } catch (e) {
      if (!silent) setError(errorMessage(t, e));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token, date, t]);

  // Opening the form or changing the day: normal load.
  useEffect(() => {
    setError(null);
    setDone(false);
    setNoteText("");
    void load();
  }, [load]);

  // Fresh dashboard data arrived (live refresh or a change made elsewhere): re-read quietly.
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    void load(true);
  }, [refreshKey, load]);

  // The tally survives a refresh or a closed tab until it is confirmed.
  useEffect(() => {
    if (locked || loading || !dirty.current) return;
    writeDraft(date, bd, notes);
  }, [bd, notes, date, locked, loading]);

  const day = sumDay(bd);
  const cur = sumCounts(bd[period]);

  function change(k: WashType, size: Size, fn: (cur: number, dayTotal: number) => number) {
    if (locked || loading) return;
    dirty.current = true;
    setDone(false);
    setBd((b) => {
      const was = b[period][k][size];
      const next = fn(was, sumDay(b).total);
      if (next < 0 || next === was || sumDay(b).total - was + next > MAX_TOTAL) return b; // never below zero, never above the limit
      return { ...b, [period]: { ...b[period], [k]: { ...b[period][k], [size]: next } } };
    });
  }
  const bump = (k: WashType, size: Size, by: number) => change(k, size, (c) => c + by);
  const typed = (k: WashType, size: Size, raw: string) => change(k, size, () => Number(raw.replace(/\D/g, "").slice(0, 5)));

  function addNote() {
    const text = noteText.replace(/\s+/g, " ").trim();
    if (!text || locked || notes.length >= MAX_NOTES) return;
    dirty.current = true;
    setNotes((n) => [...n, text.slice(0, MAX_NOTE_LEN)]);
    setNoteText("");
  }
  function removeNote(i: number) {
    if (locked) return;
    dirty.current = true;
    setNotes((n) => n.filter((_, j) => j !== i));
  }

  async function save() {
    if (inflight.current || locked || loading || day.total === 0) return;
    // A note typed but not added yet is kept, never silently lost.
    const pending = noteText.replace(/\s+/g, " ").trim().slice(0, MAX_NOTE_LEN);
    const finalNotes = pending && notes.length < MAX_NOTES ? [...notes, pending] : notes;
    // The numbers are final once confirmed: make that unmistakable before they are sent.
    if (!window.confirm(t("accountant.confirmCars", { large: formatInt(day.large, lang), small: formatInt(day.small, lang), count: formatInt(day.total, lang) }))) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await accountantApi.setCars(token, date, bd, finalNotes);
      dirty.current = false;
      clearDraft(date);
      setNoteText("");
      setDone(true);
      await load(true);
      onSaved();
    } catch (e) {
      setError(errorMessage(t, e));
      await load(true);
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  // The summary is built from what is stored (not from the screen), so it is identical every time the day is reopened.
  const summary = useMemo(
    () => (locked && saved?.hasBreakdown ? buildCountSummary({ lang, date, confirmedAt, breakdown: bd, notes, free }) : null),
    [locked, saved?.hasBreakdown, lang, date, confirmedAt, bd, notes, free],
  );
  async function copySummary() {
    if (!summary) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(summary);
      ok = true;
    } catch {
      // Older browsers / non-secure context: fall back to a temporary textarea.
      try {
        const ta = document.createElement("textarea");
        ta.value = summary;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch { /* leave ok = false */ }
    }
    setCopied(ok ? "ok" : "fail");
    window.setTimeout(() => setCopied(null), 2500);
  }

  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  const go = (d: string) => { dirty.current = false; setDate(d); };
  const canSave = !(busy || loading || locked || day.total === 0 || !date);
  const showGrid = !locked || saved?.hasBreakdown === true;

  return (
    <section className="space-y-3 pb-40 sm:space-y-4">
      {/* Header: brand + title on one side, status (and the menu) on the other */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="flex min-w-max flex-1 items-center gap-2 text-xl font-extrabold text-navy-900 min-[400px]:gap-3 min-[400px]:text-2xl sm:text-3xl lg:text-2xl">
          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center text-rp-dark min-[400px]:h-14 min-[400px]:w-14">
            <CarFront className="h-10 w-10 min-[400px]:h-12 min-[400px]:w-12" strokeWidth={1.8} aria-hidden />
            <Droplet className="absolute -end-0.5 -top-0.5 h-5 w-5 fill-sky-400 text-sky-500" aria-hidden />
          </span>
          <span>{t("accountant.recordTitle")}</span>
        </h1>
        <div className="ms-auto flex shrink-0 items-center gap-2">
          {!loading && (
            <span className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-2 text-xs font-bold sm:px-3 sm:text-sm ${locked ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`} role="status">
              {locked ? <Lock className="h-4 w-4" aria-hidden /> : <CalendarDays className="h-4 w-4" aria-hidden />}
              {t(locked ? "accountant.stateConfirmed" : "accountant.stateOpen")}
            </span>
          )}
          {onMenu && (
            <button type="button" onClick={onMenu} aria-label={t("accountant.menu")} className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-sm active:bg-slate-100">
              <Menu className="h-5 w-5" aria-hidden />
            </button>
          )}
        </div>
      </div>

      {/* Day navigation */}
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        <button type="button" onClick={() => go(addDays(date, -1))} aria-label={t("admin.prev")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 active:bg-slate-100"><Prev className="h-5 w-5" /></button>
        <label className="relative min-w-0 flex-1 cursor-pointer text-center">
          <span className="block truncate text-base font-extrabold sm:text-lg lg:text-base">{formatDate(date, lang, { weekday: true })}</span>
          <input type="date" value={date} max={today} aria-label={t("accountant.recordDate")} onChange={(e) => e.target.value && go(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
        <button type="button" onClick={() => go(addDays(date, 1))} disabled={date >= today} aria-label={t("admin.next")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 active:bg-slate-100 disabled:opacity-40"><Next className="h-5 w-5" /></button>
      </div>

      {done && locked && <div className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800" role="status">{t("accountant.successConfirmed")}</div>}

      {summary && (
        <div className={`${CARD} space-y-3`} data-testid="summary-card">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-extrabold sm:text-lg"><ClipboardList className="h-6 w-6 text-navy-800" aria-hidden />{t("summary.cardTitle")}</h2>
            <button type="button" onClick={() => void copySummary()} className={`flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-sm font-bold text-white transition active:scale-95 ${copied === "ok" ? "bg-emerald-700" : "bg-rp-dark"}`}>
              {copied === "ok" ? <Check className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />}
              {copied === "ok" ? t("summary.copied") : t("summary.copy")}
            </button>
          </div>
          {copied === "fail" && <p className="text-sm font-medium text-red-700" role="alert">{t("summary.copyFailed")}</p>}
          <pre dir="auto" className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-3 font-sans text-sm leading-relaxed text-slate-800" data-testid="summary-text">{summary}</pre>
        </div>
      )}

      {showGrid ? (
        <div className={`${CARD} space-y-3`}>
          {/* Morning / evening */}
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1" role="tablist" aria-label={t("accountant.periods")}>
            {DAY_PERIODS.map((p) => {
              const PIcon = p === "morning" ? Sun : Moon;
              const active = period === p;
              return (
                <button key={p} type="button" role="tab" aria-selected={active} data-period={p} onClick={() => setPeriod(p)}
                  className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-2 text-sm font-extrabold transition sm:text-base lg:min-h-[40px] lg:text-sm ${active ? "bg-navy-800 text-white shadow" : "text-slate-700 active:bg-white"}`}>
                  <PIcon className="h-5 w-5 shrink-0" aria-hidden />
                  <span className="truncate">{t(`accountant.period.${p}`)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${active ? "bg-white/20" : "bg-white"}`}>{formatInt(sumCounts(bd[p]).total, lang)}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-2" data-period-grid={period}>
            <div className={`${ROW} px-2`}>
              <span />
              {SIZES.map((z) => <div key={z} className="rounded-lg bg-sky-100/70 py-1.5 text-center text-sm font-bold text-sky-900">{t(z === "large" ? "accountant.large" : "accountant.small")}</div>)}
            </div>
            {WASH_TYPES.map((k) => {
              const Icon = ICONS[k];
              const special = k === "bestum" || k === "bestum_full";
              const rowTotal = bd[period][k].large + bd[period][k].small;
              return (
                <div key={k} className={`${ROW} rounded-2xl p-2 ${special ? "bg-sky-100" : "bg-slate-100/80"}`} data-wash={k}>
                  <div className={`flex min-w-0 items-center gap-2 ${special ? "text-sky-900" : "text-navy-900"}`}>
                    <span className="relative shrink-0">
                      <Icon className="h-6 w-6 sm:h-8 sm:w-8" aria-hidden />
                      {(k === "full" || k === "exterior") && <Droplets className="absolute -end-1 -top-1.5 h-3.5 w-3.5 text-sky-500" aria-hidden />}
                      {k === "bestum_full" && <Sparkles className="absolute -end-1.5 -top-1.5 h-3.5 w-3.5 text-sky-500" aria-hidden />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-extrabold leading-tight min-[360px]:text-sm sm:text-lg lg:text-sm">{t(`accountant.wash.${k}`)}</span>
                      <span className="block text-[11px] tabular-nums text-slate-500 sm:text-xs">{t("accountant.rowTotal", { count: formatInt(rowTotal, lang) })}</span>
                    </span>
                  </div>
                  {SIZES.map((z) => {
                    const value = bd[period][k][z];
                    const label = `${t(`accountant.wash.${k}`)} - ${t(z === "large" ? "accountant.large" : "accountant.small")}`;
                    return (
                      <div key={z} className={`relative rounded-2xl border bg-white p-1.5 text-center shadow-sm sm:p-2 ${special ? "border-sky-300" : "border-slate-200"}`} data-cell={`${k}-${z}`}>
                        {k === "bestum_full" && z === "small" && <span className="absolute -top-2 start-1 rounded-md bg-sky-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">{t("accountant.badgeNew")}</span>}
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          aria-label={label}
                          value={loading ? "" : String(value)}
                          disabled={locked || loading}
                          onChange={(e) => typed(k, z, e.target.value)}
                          onFocus={(e) => e.target.select()}
                          className="w-full bg-transparent text-center text-3xl font-extrabold tabular-nums text-navy-900 disabled:text-navy-900 sm:text-4xl lg:text-2xl"
                        />
                        {!locked && (
                          <div className="mt-0.5 flex gap-1.5">
                            <button type="button" onClick={() => bump(k, z, -1)} disabled={loading || value === 0} aria-label={`${t("accountant.minusOne")}: ${label}`}
                              className="flex min-h-[44px] flex-1 items-center justify-center lg:min-h-[34px] rounded-xl border border-slate-300 bg-white active:bg-slate-100 disabled:opacity-40"><Minus className="h-4 w-4" aria-hidden /></button>
                            <button type="button" onClick={() => bump(k, z, 1)} disabled={loading} aria-label={`${t("accountant.plusOne")}: ${label}`} dir="ltr"
                              className="flex min-h-[44px] flex-[2] items-center justify-center gap-0.5 lg:min-h-[34px] rounded-xl bg-rp-dark text-lg lg:text-base font-extrabold text-white transition active:scale-95 disabled:opacity-40">+1</button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            <div className={`${ROW} rounded-2xl bg-slate-100/80 p-2`}>
              <div className="flex items-center gap-2 text-sm font-extrabold text-navy-900 sm:text-lg lg:text-sm"><Calculator className="hidden h-6 w-6 shrink-0 min-[360px]:block" aria-hidden /><span className="truncate">{t("accountant.sumLabel")}</span></div>
              <div className="rounded-xl bg-sky-100/70 py-2.5 text-center text-sm font-extrabold tabular-nums sm:text-lg lg:py-1.5 lg:text-sm" data-testid="sum-large">{t("accountant.largeCount", { count: formatInt(cur.large, lang) })}</div>
              <div className="rounded-xl bg-sky-100/70 py-2.5 text-center text-sm font-extrabold tabular-nums sm:text-lg lg:py-1.5 lg:text-sm" data-testid="sum-small">{t("accountant.smallCount", { count: formatInt(cur.small, lang) })}</div>
            </div>
          </div>
        </div>
      ) : (
        <div className={`${CARD} space-y-3`}>
          <p className="text-sm text-slate-500">{t("accountant.noSplit")}</p>
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl bg-slate-100 py-2.5 text-sm font-extrabold">{saved?.large == null ? "—" : t("accountant.largeCount", { count: formatInt(saved.large, lang) })}</div>
            <div className="rounded-xl bg-slate-100 py-2.5 text-sm font-extrabold">{saved?.small == null ? "—" : t("accountant.smallCount", { count: formatInt(saved.small, lang) })}</div>
          </div>
        </div>
      )}

      {/* Notes */}
      <div className={CARD}>
        <h2 className="mb-1 flex items-center gap-2 text-base font-extrabold sm:text-lg"><FileText className="h-6 w-6 text-navy-800" aria-hidden />{t("accountant.notes")}</h2>
        {notes.length === 0 && locked && <p className="py-2 text-sm text-slate-500">{t("accountant.notesEmpty")}</p>}
        <ol className="divide-y divide-slate-100">
          {notes.map((n, i) => (
            <li key={`${i}-${n}`} className="flex items-start gap-3 py-3 text-sm sm:text-base" data-note>
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-navy-600 text-xs font-bold text-navy-800">{formatInt(i + 1, lang)}</span>
              <span className="min-w-0 flex-1 break-words">{n}</span>
              {!locked && (
                <button type="button" onClick={() => removeNote(i)} aria-label={t("accountant.noteDelete")} className="-my-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-red-600 active:bg-red-50"><X className="h-5 w-5" aria-hidden /></button>
              )}
            </li>
          ))}
        </ol>
        {!locked && (
          <div className="mt-2 flex gap-2">
            <label className="relative min-w-0 flex-1">
              <Pencil className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <input
                type="text"
                value={noteText}
                maxLength={MAX_NOTE_LEN}
                disabled={loading || notes.length >= MAX_NOTES}
                placeholder={notes.length >= MAX_NOTES ? t("accountant.noteLimit") : t("accountant.notePlaceholder")}
                aria-label={t("accountant.notePlaceholder")}
                onChange={(e) => setNoteText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addNote(); } }}
                className="h-12 w-full rounded-xl border border-slate-300 ps-9 pe-3 text-sm sm:text-base"
              />
            </label>
            <button type="button" onClick={addNote} disabled={loading || !noteText.trim() || notes.length >= MAX_NOTES}
              className="flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-navy-800 px-4 text-sm font-bold text-white active:scale-95 disabled:opacity-40 sm:px-5"><Plus className="h-4 w-4" aria-hidden />{t("accountant.noteAdd")}</button>
          </div>
        )}
      </div>

      {locked ? (
        <div className={`${CARD} space-y-3`}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-slate-600">{t("accountant.colTotalCars")}</span>
            <span className="text-3xl font-extrabold tabular-nums" data-testid="count-total">{formatInt(saved?.total ?? day.total, lang)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3 border-t border-slate-100 pt-3">
            <span className="text-sm text-slate-600">{t("accountant.colEmployeeCars")}</span>
            <span className="text-2xl font-bold tabular-nums">{employeeCount === null ? "—" : formatInt(employeeCount, lang)}</span>
          </div>
          <div className={`rounded-xl p-3 text-sm font-medium ${
            employeeCount === null ? "bg-amber-50 text-amber-800" : employeeCount === saved?.total ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
            {employeeCount === null
              ? t("accountant.statusEmployeeMissing")
              : employeeCount === saved?.total
                ? t("accountant.statusMatch")
                : t("accountant.statusMismatch", { diff: formatInt((saved?.total ?? 0) - employeeCount, lang) })}
          </div>
        </div>
      ) : (
        !loading && (
          <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-900" role="note">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> <Lines text={t("accountant.finalWarning")} />
          </div>
        )
      )}
      <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600 sm:text-sm"><Lines text={t("accountant.recordHint")} /></div>
      {error && <ErrorBanner message={error} />}

      {!locked && (
        <div className="fixed inset-x-0 bottom-0 z-30 px-3 sm:px-4" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
          <div className="mx-auto flex max-w-3xl items-center gap-3 lg:max-w-xl rounded-2xl border border-slate-200 bg-white p-2.5 shadow-[0_8px_24px_rgba(15,33,55,0.15)]">
            <button type="button" onClick={save} disabled={!canSave} className="flex min-h-[56px] shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 text-lg lg:min-h-[46px] lg:text-base font-extrabold text-white shadow transition active:scale-95 disabled:opacity-40 sm:px-9">
              <Check className="h-6 w-6" aria-hidden /> {busy ? t("common.saving") : t("accountant.recordSave")}
            </button>
            <div className="h-10 w-px shrink-0 bg-slate-200" aria-hidden />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs text-slate-500 sm:text-sm">{t("accountant.countTotal")}</div>
              <div className="flex items-center gap-2 text-3xl font-extrabold leading-tight tabular-nums sm:text-4xl lg:text-3xl">
                <span data-testid="count-total">{formatInt(day.total, lang)}</span>
                <Car className="h-6 w-6 text-navy-700" aria-hidden />
              </div>
              <div className="truncate text-xs font-semibold text-slate-600 tabular-nums">
                {t("accountant.largeCount", { count: formatInt(day.large, lang) })} · {t("accountant.smallCount", { count: formatInt(day.small, lang) })}
              </div>
            </div>
          </div>
          {!loading && dirty.current && day.total > 0 && <p className="mx-auto mt-1 max-w-3xl text-center lg:max-w-xl text-[11px] text-slate-500">{t("accountant.draftSaved")}</p>}
        </div>
      )}
    </section>
  );
}
