"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { isRemoteApiEnabled } from "@/lib/api";
import { canAccessRoute, getPermissions } from "@/lib/auth";
import { useStore } from "@/lib/store";
import { inisial, isStokKritis, statusStok } from "@/lib/ui";
import Icon, { IconName } from "@/components/Icon";
import Modal from "@/components/Modal";

const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/beranda", label: "Beranda", icon: "grid" },
  { href: "/transaksi", label: "Transaksi (POS)", icon: "receipt" },
  { href: "/stok", label: "Stok & Produk", icon: "leaf" },
  { href: "/laporan", label: "Laporan Keuangan", icon: "chart" },
];

export default function AppLayout({ children }: { children: ReactNode }) {
  const { ready, loadingData, dataError, user, dataMode, produk, logout, refreshData, setDataMode, resetDemoData } =
    useStore();
  const router = useRouter();
  const pathname = usePathname();
  const [bellOpen, setBellOpen] = useState(false);
  const [modeModal, setModeModal] = useState(false);
  const [busyMode, setBusyMode] = useState(false);
  const [busyLogout, setBusyLogout] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (!canAccessRoute(user, pathname)) {
      router.replace("/beranda");
    }
  }, [ready, user, pathname, router]);

  useEffect(() => {
    setBellOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false);
      }
    }
    if (bellOpen) document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [bellOpen]);

  if (!ready || !user) {
    return <div className="empty" style={{ paddingTop: 120 }}>Memeriksa sesi…</div>;
  }

  const perms = getPermissions(user);
  const kritis = produk.filter(isStokKritis).sort((a, b) => a.stok - b.stok);
  const hariIni = new Date().toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  async function handleLogout() {
    if (busyLogout) return;
    setBusyLogout(true);
    await logout();
    setBusyLogout(false);
    router.replace("/login");
  }

  async function switchMode(nextMode: "demo" | "produksi") {
    if (busyMode) return;
    setBusyMode(true);
    const res = await setDataMode(nextMode);
    setBusyMode(false);
    if (res.ok) {
      setModeModal(false);
    }
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">SB</div>
          <div>
            <b>Toko Sari Bunga</b>
            <span>SIPPK Florist System</span>
          </div>
        </div>
        <div className="nav-label">Menu Operasional</div>
        <nav className="nav">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={pathname.startsWith(n.href) ? "active" : ""}>
              <Icon name={n.icon} />
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="spacer" />
        <div className="usercard">
          <div className="who">
            <div className="avatar">{inisial(user.nama)}</div>
            <div>
              <b>{user.nama}</b>
              <small>
                <Icon name="shield" size={11} /> {user.peran}
              </small>
            </div>
          </div>
          {perms.canSwitchDataMode && (
            <button type="button" className="btn-mode" onClick={() => setModeModal(true)}>
              {dataMode === "demo" ? "Mode Demo" : "Produksi (MySQL)"} · Atur
            </button>
          )}
          <button type="button" onClick={handleLogout} disabled={busyLogout}>
            {busyLogout ? "Keluar…" : "Keluar"}
          </button>
        </div>
      </aside>

      <div className="content">
        <header className="topbar">
          <span className={`pill-mode ${dataMode === "demo" ? "demo" : "prod"}`}>
            {dataMode === "demo" ? "MODE DEMO" : "PRODUKSI · MYSQL"}
          </span>
          <span className="pill-open">
            <i className="dot" /> TOKO BUKA
          </span>
          <span className="topdate">
            <Icon name="calendar" size={18} />
            {hariIni}
          </span>
          <div className="bell-wrap" ref={bellRef}>
            <button
              type="button"
              className="bell"
              title="Peringatan stok menipis"
              aria-label={`Peringatan stok (${kritis.length} item)`}
              onClick={() => setBellOpen((v) => !v)}
            >
              <Icon name="bell" />
              {kritis.length > 0 && <span className="cnt">{kritis.length}</span>}
            </button>
            {bellOpen && (
              <div className="bell-pop">
                <div className="bell-pop-head">
                  <b>Peringatan Stok ({kritis.length})</b>
                  <Link href="/stok" onClick={() => setBellOpen(false)}>
                    Kelola ›
                  </Link>
                </div>
                {kritis.length === 0 ? (
                  <div className="muted" style={{ fontSize: 12, padding: "10px 0" }}>
                    Semua stok produk dalam batas aman.
                  </div>
                ) : (
                  <div className="bell-pop-list">
                    {kritis.slice(0, 6).map((p) => {
                      const st = statusStok(p);
                      return (
                        <Link
                          key={p.id}
                          href="/stok"
                          className="bell-pop-item"
                          onClick={() => setBellOpen(false)}
                        >
                          <div>
                            <b>{p.nama}</b>
                            <small className="muted">Min: {p.stokMin} unit</small>
                          </div>
                          <span className={`badge ${st === "habis" ? "crit" : "warn"}`}>
                            {st === "habis" ? "Habis" : `Sisa ${p.stok}`}
                          </span>
                        </Link>
                      );
                    })}
                    {kritis.length > 6 && (
                      <div className="muted" style={{ fontSize: 11, textAlign: "center", paddingTop: 4 }}>
                        +{kritis.length - 6} produk lainnya perlu restok
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="avatar" title={`${user.nama} (${user.peran})`}>
            {inisial(user.nama)}
          </div>
          {perms.canSwitchDataMode && (
            <button
              type="button"
              className="btn small mobile-only"
              onClick={() => setModeModal(true)}
              aria-label="Atur mode data"
            >
              Mode
            </button>
          )}
          <button
            type="button"
            className="btn small mobile-only"
            onClick={handleLogout}
            disabled={busyLogout}
            aria-label="Keluar dari sistem"
          >
            <Icon name="logout" size={16} />
          </button>
        </header>

        <main className="main">
          {dataMode === "produksi" && dataError && (
            <div className="error no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <span>{dataError}</span>
              <button type="button" className="btn small" onClick={() => refreshData()} disabled={loadingData}>
                {loadingData ? "Memuat…" : "Muat Ulang"}
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      {modeModal && perms.canSwitchDataMode && (
        <Modal title="Pengaturan Sumber Data" onClose={() => !busyMode && setModeModal(false)}>
          <p className="muted" style={{ marginBottom: 14 }}>
            Data simulasi (Mode Demo di browser) terpisah sepenuhnya dari Data Produksi (database MySQL via API PHP).
          </p>
          <div className="stack" style={{ gap: 10 }}>
            <button
              type="button"
              className={`mode-card ${dataMode === "produksi" ? "active" : ""}`}
              disabled={!isRemoteApiEnabled() || busyMode}
              onClick={() => switchMode("produksi")}
            >
              <div>
                <b>Mode Produksi (MySQL · sippk_db)</b>
                <small>Mengambil dan menyimpan seluruh transaksi, produk, stok, serta laporan ke server PHP + MySQL.</small>
              </div>
              {dataMode === "produksi" && <span className="badge">Aktif</span>}
            </button>
            <button
              type="button"
              className={`mode-card ${dataMode === "demo" ? "active" : ""}`}
              disabled={busyMode}
              onClick={() => switchMode("demo")}
            >
              <div>
                <b>Mode Demo (Simulasi Lokal)</b>
                <small>Berisi 12 produk contoh &amp; riwayat transaksi simulasi untuk uji coba tanpa menyentuh database.</small>
              </div>
              {dataMode === "demo" && <span className="badge">Aktif</span>}
            </button>
          </div>
          {dataMode === "demo" && (
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--border)" }}>
              <button
                type="button"
                className="btn danger block"
                disabled={busyMode}
                onClick={() => {
                  resetDemoData();
                  setModeModal(false);
                }}
              >
                Reset Data Demo ke Kondisi Awal
              </button>
            </div>
          )}
          <div className="modal-actions" style={{ marginTop: 14 }}>
            <button type="button" className="btn ghost" disabled={busyMode} onClick={() => setModeModal(false)}>
              Tutup
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
