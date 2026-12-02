import { useEffect, useState } from "react";
import { ErrorBanner, Spinner } from "../../components/Feedback";
import { errorMessage, useI18n } from "../../i18n";
import { adminApi } from "../../services/admin";

export default function SettingsPanel({ token }: { token: string }) {
  const { t } = useI18n();
  const [visible, setVisible] = useState<boolean | null>(null);
  const [cutoff, setCutoff] = useState(0);
  const [bizToday, setBizToday] = useState<string | null>(null);
  const [tr, setTr] = useState<{ provider: "claude" | "free"; pending: number } | null>(null);
  const [trMsg, setTrMsg] = useState<string | null>(null);
  const [opening, setOpening] = useState<{ cash: string; card: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    adminApi.getSettings(token).then((s) => {
      setVisible(s.show_payments_to_accountant);
      setCutoff(s.day_cutoff_hour);
      setBizToday(s.business_today);
      setTr({ provider: s.translation_provider, pending: s.pending_translations });
      setOpening({ cash: String(s.opening_cash ?? 0), card: String(s.opening_card ?? 0) });
    }).catch((e: unknown) => setError(errorMessage(t, e)));
  }, [token, t]);

  async function toggle() {
    if (visible === null || busy) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.setPaymentsVisible(token, !visible);
      setVisible(!visible);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  async function changeCutoff(h: number) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.setCutoffHour(token, h);
      setCutoff(h);
      const s = await adminApi.getSettings(token);
      setBizToday(s.business_today);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  async function saveOpening() {
    if (!opening || busy) return;
    const c = Number(opening.cash.replace(",", ".")), d = Number(opening.card.replace(",", "."));
    if (!Number.isFinite(c) || !Number.isFinite(d) || c < 0 || d < 0) return setError(t("errors.invalid_payment"));
    setBusy(true);
    setError(null);
    try {
      await adminApi.setOpening(token, "opening_cash", Math.round(c * 100) / 100);
      await adminApi.setOpening(token, "opening_card", Math.round(d * 100) / 100);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  async function translateNow() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setTrMsg(null);
    try {
      const r = await adminApi.translatePending(token);
      setTr({ provider: r.provider, pending: r.remaining });
      setTrMsg(t("admin.translateResult", { done: r.completed, tried: r.tried, left: r.remaining }));
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  if (visible === null && !error) return <Spinner />;
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-lg font-bold">{t("admin.settingsTitle")}</h2>
      {error && <ErrorBanner message={error} />}
      {visible !== null && (
        <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 p-4">
          <div>
            <div className="font-semibold">{t("admin.paymentsToAccountant")}</div>
            <div className="text-sm text-slate-500">{t("admin.paymentsToAccountantHint")}</div>
          </div>
          <button type="button" role="switch" aria-checked={visible} disabled={busy} onClick={toggle}
            className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${visible ? "bg-brand-600" : "bg-slate-300"}`}>
            <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${visible ? "start-7" : "start-1"}`} />
            <span className="sr-only">{visible ? t("admin.on") : t("admin.off")}</span>
          </button>
        </div>
      )}
      {visible !== null && <p className="text-sm font-medium">{visible ? t("admin.on") : t("admin.off")}</p>}
      {tr && (
        <div className="space-y-2 rounded-lg border border-slate-200 p-4">
          <div className="font-semibold">{t("admin.translateTitle")}</div>
          <div className="text-sm text-emerald-700">{t(tr.provider === "claude" ? "admin.translationClaude" : "admin.translationFree")}</div>
          <div className="text-sm text-slate-700">{t("admin.pendingItems", { count: tr.pending })}</div>
          {tr.pending > 0 && (
            <button type="button" disabled={busy} onClick={translateNow} className="rounded-lg bg-navy-800 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{t("admin.translateNow")}</button>
          )}
          {trMsg && <div className="text-sm text-slate-600" role="status">{trMsg}</div>}
        </div>
      )}
      {opening && (
        <div className="space-y-2 rounded-lg border border-slate-200 p-4">
          <div className="font-semibold">{t("admin.openingTitle")}</div>
          <div className="text-sm text-slate-500">{t("admin.openingHint")}</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm font-medium">{t("admin.openingCash")}<input value={opening.cash} onChange={(e) => setOpening({ ...opening, cash: e.target.value })} inputMode="decimal" dir="ltr" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums" /></label>
            <label className="text-sm font-medium">{t("admin.openingCard")}<input value={opening.card} onChange={(e) => setOpening({ ...opening, card: e.target.value })} inputMode="decimal" dir="ltr" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums" /></label>
          </div>
          <button type="button" disabled={busy} onClick={() => void saveOpening()} className="rounded-lg bg-navy-800 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{t("admin.save")}</button>
        </div>
      )}
      {visible !== null && (
        <div className="space-y-2 rounded-lg border border-slate-200 p-4">
          <div className="font-semibold">{t("admin.cutoffTitle")}</div>
          <div className="text-sm text-slate-500">{t("admin.cutoffHint")}</div>
          <select value={cutoff} disabled={busy} onChange={(e) => void changeCutoff(Number(e.target.value))} className="rounded-lg border border-slate-300 px-3 py-2" dir="ltr">
            {Array.from({ length: 13 }, (_, h) => (
              <option key={h} value={h}>{`${String(h).padStart(2, "0")}:00`}{h === 0 ? ` (${t("admin.cutoffMidnight")})` : ""}</option>
            ))}
          </select>
          {bizToday && <div className="text-sm text-slate-700">{t("admin.businessToday", { date: bizToday })}</div>}
        </div>
      )}
    </section>
  );
}
