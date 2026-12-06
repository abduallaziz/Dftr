import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Lock, Minus, Plus, Save, TriangleAlert } from "lucide-react";
import { ErrorBanner } from "../../components/Feedback";
import { errorMessage, useI18n } from "../../i18n";
import { addDays } from "../../utils/dates";
import { formatDate, formatInt } from "../../utils/format";
import { accountantApi } from "../../services/accountant";

const draftKey = (date: string) => `dftr.count.${date}`;
function readDraft(date: string): { large: number; small: number } {
  try {
    const v = JSON.parse(localStorage.getItem(draftKey(date)) ?? "null") as { large?: unknown; small?: unknown } | null;
    const ok = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 10000 ? n : 0);
    return { large: ok(v?.large), small: ok(v?.small) };
  } catch {
    return { large: 0, small: 0 };
  }
}
function writeDraft(date: string, large: number, small: number) {
  try {
    localStorage.setItem(draftKey(date), JSON.stringify({ large, small }));
  } catch { /* storage unavailable: the tally still works, it just is not remembered */ }
}
function clearDraft(date: string) {
  try {
    localStorage.removeItem(draftKey(date));
  } catch { /* ignore */ }
}

/** Notes read better one sentence per line. */
function Lines({ text }: { text: string }) {
  return (
    <div className="space-y-1.5">
      {text.split(/(?<=[.。।])\s+/).filter(Boolean).map((line, i) => <p key={i}>{line}</p>)}
    </div>
  );
}

interface Props {
  token: string;
  today: string;
  preset: { date: string; nonce: number } | null;
  /** Bumps when data elsewhere on the page was reloaded (e.g. the owner edited the count). */
  refreshKey: number;
  onSaved: () => void;
}

export default function CarsRecorder({ token, today, preset, refreshKey, onSaved }: Props) {
  const { t, lang, dir } = useI18n();
  const [date, setDate] = useState(today);
  const [large, setLarge] = useState(0);
  const [small, setSmall] = useState(0);
  const [saved, setSaved] = useState<number | null>(null);
  const [savedSplit, setSavedSplit] = useState<{ large: number; small: number } | null>(null);
  const [locked, setLocked] = useState(false);
  const [employeeCount, setEmployeeCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = useRef(false); // the accountant is typing: a background refresh must not overwrite it

  useEffect(() => {
    if (preset) {
      dirty.current = false;
      setDate(preset.date);
    }
  }, [preset]);

  // Always show the number that is actually stored for this day (including values corrected by the owner).
  // silent = background refresh: never blank or disable the field (that would interrupt typing) and ignore failures.
  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const r = await accountantApi.myTotal(token, date);
      setSaved(r.total_cars);
      setSavedSplit(r.large_cars !== null && r.small_cars !== null ? { large: r.large_cars, small: r.small_cars } : null);
      setLocked(r.locked);
      setEmployeeCount(r.employee_total_cars);
      if (r.locked) {
        setLarge(r.large_cars ?? 0);
        setSmall(r.small_cars ?? 0);
      } else if (!dirty.current) {
        const d = readDraft(date);
        setLarge(d.large);
        setSmall(d.small);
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

  async function save() {
    if (busy || locked || large + small === 0) return;
    // The numbers are final once confirmed: make that unmistakable before they are sent.
    if (!window.confirm(t("accountant.confirmCars", { large: formatInt(large, lang), small: formatInt(small, lang), count: formatInt(large + small, lang) }))) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await accountantApi.setCars(token, date, large, small);
      dirty.current = false;
      clearDraft(date);
      setDone(true);
      await load(true);
      onSaved();
    } catch (e) {
      setError(errorMessage(t, e));
      await load(true);
    } finally {
      setBusy(false);
    }
  }

  // The tally survives a refresh or a closed tab until it is confirmed.
  useEffect(() => {
    if (locked || loading || !dirty.current) return;
    writeDraft(date, large, small);
  }, [large, small, date, locked, loading]);

  function bump(kind: "large" | "small", by: number) {
    if (locked || loading) return;
    dirty.current = true;
    setDone(false);
    (kind === "large" ? setLarge : setSmall)((n) => Math.max(0, Math.min(10000, n + by)));
  }
  function typed(kind: "large" | "small", raw: string) {
    if (locked || loading) return;
    dirty.current = true;
    setDone(false);
    const n = Number(raw.replace(/\D/g, "").slice(0, 5));
    (kind === "large" ? setLarge : setSmall)(Math.min(10000, n));
  }
  const total = large + small;

  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  const go = (d: string) => { dirty.current = false; setDate(d); };
  const canSave = !(busy || loading || locked || total === 0 || !date);

  return (
    <section className="space-y-4 pb-32">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{t("accountant.recordTitle")}</h2>
        {!loading && (
          <span className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${locked ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`} role="status">
            {locked && <Lock className="h-3.5 w-3.5" aria-hidden />} {t(locked ? "accountant.stateConfirmed" : "accountant.stateOpen")}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2">
        <button type="button" onClick={() => go(addDays(date, -1))} aria-label={t("admin.prev")} className="rounded-xl border border-slate-200 p-3"><Prev className="h-5 w-5" /></button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate font-bold">{formatDate(date, lang, { weekday: true })}</div>
          <input type="date" value={date} max={today} aria-label={t("accountant.recordDate")} onChange={(e) => e.target.value && go(e.target.value)} className="mt-0.5 w-full bg-transparent text-center text-xs text-slate-500" />
        </div>
        <button type="button" onClick={() => go(addDays(date, 1))} disabled={date >= today} aria-label={t("admin.next")} className="rounded-xl border border-slate-200 p-3 disabled:opacity-40"><Next className="h-5 w-5" /></button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {(["large", "small"] as const).map((kind) => {
          const value = kind === "large" ? large : small;
          const label = t(kind === "large" ? "accountant.large" : "accountant.small");
          return (
            <div key={kind} className="rounded-2xl border-2 border-slate-200 bg-white p-3 text-center" data-kind={kind}>
              <div className="text-base font-bold">{label}</div>
              <input
                type="text"
                inputMode="numeric"
                dir="ltr"
                aria-label={label}
                value={loading ? "" : String(value)}
                disabled={locked || loading}
                onChange={(e) => typed(kind, e.target.value)}
                onFocus={(e) => e.target.select()}
                className="my-2 w-full rounded-xl bg-slate-50 py-3 text-center text-5xl font-extrabold tabular-nums disabled:text-slate-900"
              />
              {!locked && (
                <div className="space-y-2">
                  <button type="button" onClick={() => bump(kind, 1)} disabled={loading} aria-label={t("accountant.plusOne")}
                    className="flex w-full items-center justify-center gap-1 rounded-xl bg-navy-800 py-5 text-3xl font-bold text-white active:scale-95 disabled:opacity-40"><Plus className="h-8 w-8" aria-hidden /> 1</button>
                  <button type="button" onClick={() => bump(kind, -1)} disabled={loading || value === 0} aria-label={t("accountant.minusOne")}
                    className="flex w-full items-center justify-center rounded-xl border border-slate-300 py-2.5 disabled:opacity-40"><Minus className="h-5 w-5" aria-hidden /></button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {locked ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-slate-600">{t("accountant.colTotalCars")}</span>
            <span className="text-3xl font-extrabold tabular-nums" data-testid="count-total">{formatInt(total, lang)}</span>
          </div>
          {saved !== null && savedSplit === null && <p className="text-sm text-slate-500">{t("accountant.noSplit")}</p>}
          <div className="flex items-baseline justify-between border-t border-slate-100 pt-3">
            <span className="text-sm text-slate-600">{t("accountant.colEmployeeCars")}</span>
            <span className="text-2xl font-bold tabular-nums">{employeeCount === null ? "—" : formatInt(employeeCount, lang)}</span>
          </div>
          <div className={`rounded-lg p-3 text-sm font-medium ${
            employeeCount === null ? "bg-amber-50 text-amber-800" : employeeCount === saved ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
            {employeeCount === null
              ? t("accountant.statusEmployeeMissing")
              : employeeCount === saved
                ? t("accountant.statusMatch")
                : t("accountant.statusMismatch", { diff: formatInt((saved ?? 0) - employeeCount, lang) })}
          </div>
        </div>
      ) : (
        !loading && (
          <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-900" role="note">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> <Lines text={t("accountant.finalWarning")} />
          </div>
        )
      )}
      <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600"><Lines text={t("accountant.recordHint")} /></div>
      {error && <ErrorBanner message={error} />}

      {!locked && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white px-4 pt-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs text-slate-500">{t("accountant.countTotal")}</div>
              <div className="text-3xl font-extrabold tabular-nums" data-testid="count-total">{formatInt(total, lang)}</div>
            </div>
            <button type="button" onClick={save} disabled={!canSave} className="flex items-center gap-2 rounded-xl bg-emerald-700 px-7 py-4 text-lg font-bold text-white disabled:opacity-40">
              <Save className="h-5 w-5" aria-hidden /> {busy ? t("common.saving") : t("accountant.recordSave")}
            </button>
          </div>
          {!loading && dirty.current && total > 0 && <p className="mx-auto mt-1 max-w-xl text-[11px] text-slate-500">{t("accountant.draftSaved")}</p>}
          {done && <p className="sr-only" role="status">{t("accountant.recordSaved")}</p>}
        </div>
      )}
    </section>
  );
}
