import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Armchair, Calculator, ChevronLeft, ChevronRight, Cog, Droplets, Lock, Minus, NotebookPen, Pencil, Plus, Save, Sparkles, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { ErrorBanner } from "../../components/Feedback";
import { errorMessage, useI18n } from "../../i18n";
import { addDays } from "../../utils/dates";
import { formatDate, formatInt } from "../../utils/format";
import { accountantApi } from "../../services/accountant";
import { emptyBreakdown, WASH_TYPES, type Breakdown, type WashType } from "../../types";

const MAX_TOTAL = 10000;
const MAX_NOTES = 30;
const MAX_NOTE_LEN = 200;
const ICONS: Record<WashType, LucideIcon> = { full: Sparkles, exterior: Droplets, interior: Armchair, bestum: Cog };

const draftKey = (date: string) => `dftr.count2.${date}`;
const okCount = (n: unknown): number => (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= MAX_TOTAL ? n : 0);
function readDraft(date: string): { bd: Breakdown; notes: string[] } {
  const bd = emptyBreakdown();
  let notes: string[] = [];
  try {
    const v = JSON.parse(localStorage.getItem(draftKey(date)) ?? "null") as { bd?: Record<string, { large?: unknown; small?: unknown }>; notes?: unknown } | null;
    for (const k of WASH_TYPES) bd[k] = { large: okCount(v?.bd?.[k]?.large), small: okCount(v?.bd?.[k]?.small) };
    if (Array.isArray(v?.notes)) notes = v.notes.filter((n): n is string => typeof n === "string" && n.length > 0 && n.length <= MAX_NOTE_LEN).slice(0, MAX_NOTES);
  } catch { /* unreadable draft: start empty */ }
  return { bd, notes };
}
function writeDraft(date: string, bd: Breakdown, notes: string[]) {
  try {
    localStorage.setItem(draftKey(date), JSON.stringify({ bd, notes }));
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

const sums = (bd: Breakdown) => {
  let large = 0;
  let small = 0;
  for (const k of WASH_TYPES) {
    large += bd[k].large;
    small += bd[k].small;
  }
  return { large, small, total: large + small };
};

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
  const [bd, setBd] = useState<Breakdown>(emptyBreakdown);
  const [notes, setNotes] = useState<string[]>([]);
  const [noteText, setNoteText] = useState("");
  const [saved, setSaved] = useState<{ total: number; large: number | null; small: number | null; hasBreakdown: boolean } | null>(null);
  const [locked, setLocked] = useState(false);
  const [employeeCount, setEmployeeCount] = useState<number | null>(null);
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
      setSaved(r.total_cars === null ? null : { total: r.total_cars, large: r.large_cars, small: r.small_cars, hasBreakdown: r.breakdown !== null });
      setLocked(r.locked);
      setEmployeeCount(r.employee_total_cars);
      if (r.locked) {
        const b = emptyBreakdown();
        if (r.breakdown) for (const k of WASH_TYPES) b[k] = { large: okCount(r.breakdown[k]?.large), small: okCount(r.breakdown[k]?.small) };
        setBd(b);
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

  const { large, small, total } = sums(bd);

  function bump(k: WashType, size: "large" | "small", by: number) {
    if (locked || loading) return;
    dirty.current = true;
    setDone(false);
    setBd((b) => {
      const cur = b[k][size];
      const next = cur + by;
      if (next < 0 || sums(b).total + by > MAX_TOTAL) return b; // never below zero, never above the limit
      return { ...b, [k]: { ...b[k], [size]: next } };
    });
  }
  function typed(k: WashType, size: "large" | "small", raw: string) {
    if (locked || loading) return;
    dirty.current = true;
    setDone(false);
    const n = Number(raw.replace(/\D/g, "").slice(0, 5));
    setBd((b) => (sums({ ...b, [k]: { ...b[k], [size]: n } }).total > MAX_TOTAL ? b : { ...b, [k]: { ...b[k], [size]: n } }));
  }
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
    if (inflight.current || locked || loading || total === 0) return;
    // A note typed but not added yet is kept, never silently lost.
    const pending = noteText.replace(/\s+/g, " ").trim().slice(0, MAX_NOTE_LEN);
    const finalNotes = pending && notes.length < MAX_NOTES ? [...notes, pending] : notes;
    // The numbers are final once confirmed: make that unmistakable before they are sent.
    if (!window.confirm(t("accountant.confirmCars", { large: formatInt(large, lang), small: formatInt(small, lang), count: formatInt(total, lang) }))) return;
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

  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  const go = (d: string) => { dirty.current = false; setDate(d); };
  const canSave = !(busy || loading || locked || total === 0 || !date);
  const showGrid = !locked || saved?.hasBreakdown === true;
  const sizes = ["large", "small"] as const;

  return (
    <section className="space-y-4 pb-36">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-extrabold">{t("accountant.recordTitle")}</h2>
        {!loading && (
          <span className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${locked ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`} role="status">
            {locked && <Lock className="h-3.5 w-3.5" aria-hidden />} {t(locked ? "accountant.stateConfirmed" : "accountant.stateOpen")}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        <button type="button" onClick={() => go(addDays(date, -1))} aria-label={t("admin.prev")} className="rounded-xl border border-slate-200 p-3 active:bg-slate-100"><Prev className="h-5 w-5" /></button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate font-bold">{formatDate(date, lang, { weekday: true })}</div>
          <input type="date" value={date} max={today} aria-label={t("accountant.recordDate")} onChange={(e) => e.target.value && go(e.target.value)} className="mt-0.5 w-full bg-transparent text-center text-xs text-slate-500" />
        </div>
        <button type="button" onClick={() => go(addDays(date, 1))} disabled={date >= today} aria-label={t("admin.next")} className="rounded-xl border border-slate-200 p-3 active:bg-slate-100 disabled:opacity-40"><Next className="h-5 w-5" /></button>
      </div>

      {done && locked && <div className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800" role="status">{t("accountant.successConfirmed")}</div>}

      {showGrid ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="grid grid-cols-[84px_1fr_1fr] items-center gap-2">
            <span />
            {sizes.map((z) => <div key={z} className="rounded-lg bg-slate-100 py-1 text-center text-sm font-bold">{t(z === "large" ? "accountant.large" : "accountant.small")}</div>)}
            {WASH_TYPES.map((k) => {
              const Icon = ICONS[k];
              const special = k === "bestum";
              const rowTotal = bd[k].large + bd[k].small;
              return (
                <Fragment key={k}>
                  <div className={`flex flex-col items-center gap-0.5 rounded-xl px-1 py-2 text-center ${special ? "bg-sky-100 text-sky-900" : "bg-slate-50"}`} data-wash={k}>
                    <Icon className="h-6 w-6" aria-hidden />
                    <span className="text-[13px] font-extrabold leading-tight">{t(`accountant.wash.${k}`)}</span>
                    <span className="text-[11px] text-slate-500 tabular-nums">{t("accountant.rowTotal", { count: formatInt(rowTotal, lang) })}</span>
                  </div>
                  {sizes.map((z) => {
                    const value = bd[k][z];
                    const label = `${t(`accountant.wash.${k}`)} - ${t(z === "large" ? "accountant.large" : "accountant.small")}`;
                    return (
                      <div key={z} className={`rounded-xl border-2 p-1.5 text-center ${special ? "border-sky-300 bg-sky-50" : "border-slate-200 bg-white"}`} data-cell={`${k}-${z}`}>
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          aria-label={label}
                          value={loading ? "" : String(value)}
                          disabled={locked || loading}
                          onChange={(e) => typed(k, z, e.target.value)}
                          onFocus={(e) => e.target.select()}
                          className="w-full bg-transparent text-center text-3xl font-extrabold tabular-nums disabled:text-slate-900"
                        />
                        {!locked && (
                          <div className="mt-1 flex gap-1">
                            <button type="button" onClick={() => bump(k, z, -1)} disabled={loading || value === 0} aria-label={`${t("accountant.minusOne")}: ${label}`}
                              className="flex flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white py-2.5 active:bg-slate-100 disabled:opacity-40"><Minus className="h-4 w-4" aria-hidden /></button>
                            <button type="button" onClick={() => bump(k, z, 1)} disabled={loading} aria-label={`${t("accountant.plusOne")}: ${label}`}
                              dir="ltr" className="flex flex-[2] items-center justify-center gap-0.5 rounded-lg bg-navy-800 py-2.5 text-lg font-extrabold text-white transition active:scale-95 active:bg-navy-600 disabled:opacity-40"><Plus className="h-4 w-4" aria-hidden />1</button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </Fragment>
              );
            })}
            <div className="flex items-center justify-center gap-1 text-sm font-extrabold text-slate-700"><Calculator className="h-4 w-4" aria-hidden />{t("accountant.sumLabel")}</div>
            <div className="rounded-lg bg-slate-100 py-2 text-center text-sm font-extrabold tabular-nums" data-testid="sum-large">{t("accountant.largeCount", { count: formatInt(large, lang) })}</div>
            <div className="rounded-lg bg-slate-100 py-2 text-center text-sm font-extrabold tabular-nums" data-testid="sum-small">{t("accountant.smallCount", { count: formatInt(small, lang) })}</div>
          </div>
        </div>
      ) : (
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">{t("accountant.noSplit")}</p>
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg bg-slate-100 py-2 text-sm font-extrabold">{saved?.large === null || saved?.large === undefined ? "—" : t("accountant.largeCount", { count: formatInt(saved.large, lang) })}</div>
            <div className="rounded-lg bg-slate-100 py-2 text-sm font-extrabold">{saved?.small === null || saved?.small === undefined ? "—" : t("accountant.smallCount", { count: formatInt(saved.small, lang) })}</div>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <h3 className="mb-1 flex items-center gap-2 text-base font-extrabold"><NotebookPen className="h-5 w-5 text-navy-800" aria-hidden />{t("accountant.notes")}</h3>
        {notes.length === 0 && locked && <p className="py-2 text-sm text-slate-500">{t("accountant.notesEmpty")}</p>}
        <ol className="divide-y divide-slate-100">
          {notes.map((n, i) => (
            <li key={`${i}-${n}`} className="flex items-start gap-2.5 py-2.5 text-sm" data-note>
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-navy-600 text-xs font-bold text-navy-800">{formatInt(i + 1, lang)}</span>
              <span className="min-w-0 flex-1 break-words">{n}</span>
              {!locked && (
                <button type="button" onClick={() => removeNote(i)} aria-label={t("accountant.noteDelete")} className="rounded-lg p-1.5 text-red-600 active:bg-red-50"><X className="h-5 w-5" aria-hidden /></button>
              )}
            </li>
          ))}
        </ol>
        {!locked && (
          <div className="mt-2 flex gap-2">
            <label className="relative flex-1">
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
                className="w-full rounded-xl border border-slate-300 py-3 ps-9 pe-3 text-sm"
              />
            </label>
            <button type="button" onClick={addNote} disabled={loading || !noteText.trim() || notes.length >= MAX_NOTES}
              className="flex items-center gap-1 rounded-xl bg-navy-800 px-4 text-sm font-bold text-white active:scale-95 disabled:opacity-40"><Plus className="h-4 w-4" aria-hidden />{t("accountant.noteAdd")}</button>
          </div>
        )}
      </div>

      {locked ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-slate-600">{t("accountant.colTotalCars")}</span>
            <span className="text-3xl font-extrabold tabular-nums" data-testid="count-total">{formatInt(saved?.total ?? total, lang)}</span>
          </div>
          <div className="flex items-baseline justify-between border-t border-slate-100 pt-3">
            <span className="text-sm text-slate-600">{t("accountant.colEmployeeCars")}</span>
            <span className="text-2xl font-bold tabular-nums">{employeeCount === null ? "—" : formatInt(employeeCount, lang)}</span>
          </div>
          <div className={`rounded-lg p-3 text-sm font-medium ${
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
      <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600"><Lines text={t("accountant.recordHint")} /></div>
      {error && <ErrorBanner message={error} />}

      {!locked && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white px-4 pt-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs text-slate-500">{t("accountant.countTotal")}</div>
              <div className="text-3xl font-extrabold leading-tight tabular-nums" data-testid="count-total">{formatInt(total, lang)}</div>
              <div className="truncate text-xs font-semibold text-slate-600 tabular-nums">
                {t("accountant.largeCount", { count: formatInt(large, lang) })} · {t("accountant.smallCount", { count: formatInt(small, lang) })}
              </div>
            </div>
            <button type="button" onClick={save} disabled={!canSave} className="flex items-center gap-2 rounded-xl bg-emerald-700 px-7 py-4 text-lg font-bold text-white transition active:scale-95 disabled:opacity-40">
              <Save className="h-5 w-5" aria-hidden /> {busy ? t("common.saving") : t("accountant.recordSave")}
            </button>
          </div>
          {!loading && dirty.current && total > 0 && <p className="mx-auto mt-1 max-w-xl text-[11px] text-slate-500">{t("accountant.draftSaved")}</p>}
        </div>
      )}
    </section>
  );
}
