import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { useI18n } from "../i18n";

/** Bottom sheet on phones, centred dialog on larger screens. Esc and the backdrop close it. */
export default function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useI18n();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 sm:max-w-md sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-rp-text">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t("admin.close")} className="rounded-lg border border-rp-line p-1.5"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
