import { useMemo, useRef, useState } from "react";
import Modal from "../../components/Modal";
import { ErrorBanner } from "../../components/Feedback";
import { errorMessage, useI18n } from "../../i18n";
import { adminApi } from "../../services/admin";
import type { Settlement } from "../../types";
import { formatSar, newClientKey, parseLooseAmount } from "../../utils/format";

const RIYADH_OFFSET = "+03:00";

/** Current Saudi time as a datetime-local value (YYYY-MM-DDTHH:mm). */
function riyadhNowLocal(): string {
  const d = new Date(Date.now() + 3 * 3_600_000);
  return d.toISOString().slice(0, 16);
}

export default function TransferDialog({ token, s, mode, onClose, onDone }: { token: string; s: Settlement; mode: "one" | "all"; onClose: () => void; onDone: () => void }) {
  const { t, lang } = useI18n();
  const [source, setSource] = useState<"cash" | "card">(s.available_cash > 0 || s.available_card <= 0 ? "cash" : "card");
  const [amount, setAmount] = useState("");
  const [at, setAt] = useState(riyadhNowLocal());
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  // Synchronous lock: state updates are asynchronous, so rapid taps could otherwise slip through before the button disables.
  const inflight = useRef(false);
  const [error, setError] = useState<string | null>(null);
  // One key per opened dialog: a double tap or a resent request can never record the transfer twice.
  const keys = useMemo(() => ({ one: newClientKey(), cash: newClientKey(), card: newClientKey() }), []);
  const avail = source === "cash" ? s.available_cash : s.available_card;
  const n = parseLooseAmount(amount) ?? 0;
  const validAmount = n > 0 && n <= avail + 1e-9;
  const atIso = `${at}:00${RIYADH_OFFSET}`;
  // A transfer cannot be dated in the future (the server refuses it too).
  const futureDate = Date.parse(atIso) > Date.now() + 86_400_000;

  async function submit() {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    try {
      if (mode === "all") {
        await adminApi.transferAll(token, { at: atIso, reference, note, client_key_cash: keys.cash, client_key_card: keys.card });
      } else {
        await adminApi.recordTransfer(token, { source, amount: n, at: atIso, reference, note, client_key: keys.one });
      }
      onDone();
    } catch (e) {
      setError(errorMessage(t, e));
      setBusy(false);
      inflight.current = false;
    }
  }

  const input = "mt-1 w-full rounded-lg border border-rp-line px-3 py-2.5";
  return (
    <Modal title={mode === "all" ? t("transfer.allTitle") : t("transfer.record")} onClose={onClose}>
      <div className="space-y-3">
        {error && <ErrorBanner message={error} />}
        {mode === "all" ? (
          <div className="space-y-2 text-sm">
            <p className="text-rp-sub">{t("transfer.allBody")}</p>
            <div className="flex justify-between rounded-lg bg-rp-incbg px-3 py-2 font-semibold text-rp-inc"><span>{t("pay.cash")}</span><span dir="ltr">{formatSar(Math.max(0, s.available_cash), lang)}</span></div>
            <div className="flex justify-between rounded-lg bg-rp-netbg px-3 py-2 font-semibold text-rp-net"><span>{t("pay.card")}</span><span dir="ltr">{formatSar(Math.max(0, s.available_card), lang)}</span></div>
            {s.available_cash <= 0 && s.available_card <= 0 && <p className="text-rp-exp">{t("transfer.none")}</p>}
          </div>
        ) : (
          <>
            <div>
              <div className="text-sm font-medium text-rp-text">{t("transfer.source")}</div>
              <div className="mt-1 grid grid-cols-2 gap-2" role="group">
                {(["cash", "card"] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={source === k} onClick={() => setSource(k)}
                    className={`rounded-lg border px-3 py-2 text-sm font-semibold ${source === k ? "border-rp-navy bg-rp-navy text-white" : "border-rp-line"}`}>
                    {t(k === "cash" ? "pay.cash" : "pay.card")}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-sm text-rp-sub">{t("transfer.available")}: <b className="text-rp-text" dir="ltr">{formatSar(avail, lang)}</b></p>
            </div>
            <label className="block text-sm font-medium text-rp-text">{t("transfer.amount")}
              <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00" dir="ltr" className={`${input} tabular-nums`} />
            </label>
          </>
        )}
        <label className="block text-sm font-medium text-rp-text">{t("transfer.at")}
          <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={input} dir="ltr" />
        </label>
        <label className="block text-sm font-medium text-rp-text">{t("transfer.reference")}
          <input value={reference} maxLength={60} onChange={(e) => setReference(e.target.value)} className={input} dir="ltr" />
        </label>
        <label className="block text-sm font-medium text-rp-text">{t("transfer.note")}
          <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} className={input} />
        </label>
        {futureDate && <p className="text-sm text-rp-exp" role="alert">{t("transfer.futureDate")}</p>}
        <p className="text-xs text-rp-sub">{t("transfer.hint")}</p>
        <div className="flex gap-2">
          <button type="button" disabled={busy || !at || futureDate || (mode === "one" ? !validAmount : s.available_cash <= 0 && s.available_card <= 0)} onClick={submit}
            className="flex-1 rounded-lg bg-rp-navy px-4 py-2.5 font-semibold text-white disabled:opacity-40">{t("transfer.confirm")}</button>
          <button type="button" onClick={onClose} className="rounded-lg border border-rp-line px-4 py-2.5 font-medium">{t("transfer.cancel")}</button>
        </div>
      </div>
    </Modal>
  );
}
