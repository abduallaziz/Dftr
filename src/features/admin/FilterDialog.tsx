import { useState } from "react";
import Modal from "../../components/Modal";
import { useI18n } from "../../i18n";

export default function FilterDialog({ today, from, to, onApply, onReset, onClose }: {
  today: string; from: string; to: string; onApply: (from: string, to: string) => void; onReset: () => void; onClose: () => void;
}) {
  const { t } = useI18n();
  const [f, setF] = useState(from);
  const [e, setE] = useState(to);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(f) && /^\d{4}-\d{2}-\d{2}$/.test(e) && f <= e && e <= today;
  return (
    <Modal title={t("monthly.filter")} onClose={onClose}>
      <div className="space-y-3">
        <label className="block text-sm font-medium text-rp-text">{t("monthly.from")}
          <input type="date" value={f} max={today} onChange={(x) => setF(x.target.value)} className="mt-1 w-full rounded-lg border border-rp-line px-3 py-2.5" dir="ltr" />
        </label>
        <label className="block text-sm font-medium text-rp-text">{t("monthly.to")}
          <input type="date" value={e} max={today} min={f} onChange={(x) => setE(x.target.value)} className="mt-1 w-full rounded-lg border border-rp-line px-3 py-2.5" dir="ltr" />
        </label>
        {!valid && <p className="text-sm text-rp-exp" role="alert">{t("monthly.invalidRange")}</p>}
        <div className="flex gap-2 pt-1">
          <button type="button" disabled={!valid} onClick={() => onApply(f, e)} className="flex-1 rounded-lg bg-rp-navy px-4 py-2.5 font-semibold text-white disabled:opacity-40">{t("monthly.apply")}</button>
          <button type="button" onClick={onReset} className="rounded-lg border border-rp-line px-4 py-2.5 font-medium">{t("monthly.reset")}</button>
        </div>
      </div>
    </Modal>
  );
}
