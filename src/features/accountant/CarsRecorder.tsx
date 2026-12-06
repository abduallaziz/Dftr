import { useCallback, useEffect, useRef, useState } from "react";
import { Lock, Minus, Plus, Save, TriangleAlert } from "lucide-react";
import { ErrorBanner } from "../../components/Feedback";
import { errorMessage, useI18n } from "../../i18n";
import { formatInt } from "../../utils/format";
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

interface Props {
  token: string;
  today: string;
  preset: { date: string; nonce: number } | null;
  /** Bumps when data elsewhere on the page was reloaded (e.g. the owner edited the count). */
  refreshKey: number;
  onSaved: () => void;
}

export default function CarsRecorder({ token, today, preset, refreshKey, onSaved }: Props) {
  const { t, lang } = useI18n();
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

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-xl font-bold">{t("accountant.recordTitle")}</h2>
      <label className="block text-sm">
        <span className="mb-1 block text-slate-600">{t("accountant.recordDate")}</span>
        <input type="date" value={date} max={today} onChange={(e) => { if (e.target.value) { dirty.current = false; setDate(e.target.value); } }} className="rounded-lg border border-slate-300 px-3 py-2" />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        {(["large", "small"] as const).map((kind) => {
          const value = kind === "large" ? large : small;
          return (
            <div key={kind} className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-3 text-center" data-kind={kind}>
              <div className="text-lg font-bold">{t(kind === "large" ? "accountant.large" : "accountant.small")}</div>
              <input
                type="text"
                inputMode="numeric"
                dir="ltr"
                aria-label={t(kind === "large" ? "accountant.large" : "accountant.small")}
                value={loading ? "" : String(value)}
                disabled={locked || loading}
                onChange={(e) => typed(kind, e.target.value)}
                onFocus={(e) => e.target.select()}
                className="my-2 w-full rounded-xl border border-slate-300 bg-white py-2 text-center text-5xl font-extrabold tabular-nums disabled:bg-slate-100 disabled:text-slate-900"
              />
              <div className="grid grid-cols-[1fr_3fr] gap-2">
                <button type="button" onClick={() => bump(kind, -1)} disabled={locked || loading || value === 0} aria-label={t("accountant.minusOne")}
                  className="flex items-center justify-center rounded-xl border border-slate-300 bg-white py-4 disabled:opacity-40"><Minus className="h-6 w-6" aria-hidden /></button>
                <button type="button" onClick={() => bump(kind, 1)} disabled={locked || loading} aria-label={t("accountant.plusOne")}
                  className="flex items-center justify-center gap-2 rounded-xl bg-navy-800 py-4 text-2xl font-bold text-white active:scale-95 disabled:opacity-40"><Plus className="h-7 w-7" aria-hidden /> 1</button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-navy-800 px-4 py-3 text-white">
        <span className="text-sm">{t("accountant.countTotal")}</span>
        <span className="text-3xl font-extrabold tabular-nums" data-testid="count-total">{formatInt(total, lang)}</span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={busy || loading || locked || total === 0 || !date} className="flex items-center gap-2 rounded-lg bg-navy-800 px-6 py-3 text-lg font-medium text-white disabled:opacity-50">
          <Save className="h-5 w-5" aria-hidden /> {busy ? t("common.saving") : t("accountant.recordSave")}
        </button>
        {locked && (
          <span className="flex items-center gap-1 text-sm font-medium text-slate-600" role="status">
            <Lock className="h-4 w-4" aria-hidden /> {t("accountant.recordLocked")}
          </span>
        )}
        {done && !locked && <span className="text-sm font-medium text-emerald-700" role="status">{t("accountant.recordSaved")}</span>}
        {!locked && !loading && dirty.current && total > 0 && <span className="text-xs text-slate-500">{t("accountant.draftSaved")}</span>}
      </div>
      {locked && saved !== null && savedSplit === null && <p className="text-sm text-slate-500">{t("accountant.noSplit")}</p>}
      {!locked && !loading && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm font-medium text-amber-900" role="note">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {t("accountant.finalWarning")}
        </p>
      )}
      {saved !== null && !loading && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-xs text-slate-500">{t("accountant.colTotalCars")}</div>
            <div className="text-2xl font-bold tabular-nums">{formatInt(saved, lang)}</div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-xs text-slate-500">{t("accountant.colEmployeeCars")}</div>
            <div className="text-2xl font-bold tabular-nums">{employeeCount === null ? "—" : formatInt(employeeCount, lang)}</div>
          </div>
          <div className={`flex items-center rounded-lg p-3 text-sm font-medium ${
            employeeCount === null ? "bg-amber-50 text-amber-800" : employeeCount === saved ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
            {employeeCount === null
              ? t("accountant.statusEmployeeMissing")
              : employeeCount === saved
                ? t("accountant.statusMatch")
                : t("accountant.statusMismatch", { diff: formatInt(saved - employeeCount, lang) })}
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500">{t("accountant.recordHint")}</p>
      {error && <ErrorBanner message={error} />}
    </section>
  );
}
