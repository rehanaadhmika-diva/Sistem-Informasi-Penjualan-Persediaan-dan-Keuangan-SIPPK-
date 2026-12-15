"use client";

import { useStore } from "@/lib/store";
import Icon from "./Icon";

export default function ToastContainer() {
  const { toasts, dismissToast } = useStore();

  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack no-print" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.tipe}`}>
          <span className="toast-ico">
            <Icon
              name={t.tipe === "ok" ? "check" : t.tipe === "error" || t.tipe === "warn" ? "warning" : "bell"}
              size={16}
            />
          </span>
          <span className="toast-msg">{t.teks}</span>
          <button
            type="button"
            className="toast-close"
            onClick={() => dismissToast(t.id)}
            aria-label="Tutup notifikasi"
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
