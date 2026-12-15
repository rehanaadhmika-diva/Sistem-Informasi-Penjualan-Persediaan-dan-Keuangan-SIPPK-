"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { isRemoteApiEnabled } from "@/lib/api";
import { useStore } from "@/lib/store";
import { DataMode } from "@/lib/types";
import Icon from "@/components/Icon";

export default function LoginPage() {
  const { ready, user, dataMode, login } = useStore();
  const router = useRouter();
  const remoteAvailable = isRemoteApiEnabled();

  const [modeLogin, setModeLogin] = useState<DataMode>(dataMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ready) {
      setModeLogin(dataMode);
    }
  }, [ready, dataMode]);

  useEffect(() => {
    if (ready && user) router.replace("/beranda");
  }, [ready, user, router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!email.trim() || !password) {
      setError("Email dan kata sandi wajib diisi.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const err = await login(email, password, modeLogin);
    setSubmitting(false);
    if (err) setError(err);
    else router.replace("/beranda");
  }

  return (
    <div className="login-wrap">
      <section className="login-side">
        <div className="brand">
          <div className="brand-logo">SB</div>
          <div>
            <b>Toko Sari Bunga</b>
            <span>SIPPK Florist System</span>
          </div>
        </div>
        <div>
          <h2>Kelola penjualan, stok, dan keuntungan dalam satu sistem.</h2>
          <p>Catat transaksi kasir, pantau persediaan bunga dan perlengkapan berkebun, serta lihat laporan laba rugi tanpa hitung manual.</p>
        </div>
        <small style={{ color: "#a5d0b9" }}>Sistem Informasi Penjualan, Persediaan, dan Keuangan</small>
      </section>

      <section className="login-form-wrap">
        <form className="login-card" onSubmit={onSubmit}>
          <h1>Masuk ke SIPPK</h1>
          <p className="sub">Gunakan akun Admin (kasir/stok) atau Pemilik toko.</p>

          <div className="seg" style={{ width: "100%", marginBottom: 16 }}>
            <button
              type="button"
              style={{ flex: 1 }}
              className={modeLogin === "produksi" ? "active" : ""}
              disabled={!remoteAvailable || submitting}
              onClick={() => {
                setModeLogin("produksi");
                setEmail("");
                setPassword("");
                setError(null);
              }}
            >
              Produksi (Supabase)
            </button>
            <button
              type="button"
              style={{ flex: 1 }}
              className={modeLogin === "demo" ? "active" : ""}
              disabled={submitting}
              onClick={() => {
                setModeLogin("demo");
                setError(null);
              }}
            >
              Mode Demo
            </button>
          </div>

          {error && <div className="error">{error}</div>}
          <label className="field">
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              placeholder="nama@saribunga.id"
              autoComplete="username"
              disabled={submitting}
            />
          </label>
          <label className="field">
            Kata Sandi
            <div className="pass-wrap">
              <input
                type={showPass ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="••••••••"
                autoComplete="current-password"
                disabled={submitting}
              />
              <button
                type="button"
                className="pass-toggle"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
              >
                <Icon name={showPass ? "eyeOff" : "eye"} size={18} />
              </button>
            </div>
          </label>
          <button className="btn primary touch block" type="submit" disabled={submitting}>
            {submitting ? "Memeriksa akun…" : "Masuk"}
          </button>
          <button
            type="button"
            className="lupa"
            onClick={() => setError("Hubungi pemilik toko untuk mengatur ulang kata sandi akun Anda.")}
          >
            Lupa kata sandi?
          </button>

          {modeLogin === "demo" ? (
            <div className="hint">
              <div style={{ marginBottom: 6 }}>
                <b>Akun simulasi (Mode Demo lokal):</b>
              </div>
              <div className="hint-row">
                <span>Admin (Kasir &amp; Stok):</span>
                <button
                  type="button"
                  className="hint-fill"
                  onClick={() => {
                    setEmail("admin@saribunga.id");
                    setPassword("admin123");
                    setError(null);
                  }}
                >
                  admin@saribunga.id / admin123
                </button>
              </div>
              <div className="hint-row">
                <span>Pemilik (Akses Penuh):</span>
                <button
                  type="button"
                  className="hint-fill"
                  onClick={() => {
                    setEmail("pemilik@saribunga.id");
                    setPassword("pemilik123");
                    setError(null);
                  }}
                >
                  pemilik@saribunga.id / pemilik123
                </button>
              </div>
            </div>
          ) : (
            <div className="hint">
              Mode Produksi terhubung ke <b>Supabase</b> (Auth + PostgreSQL). Masuk menggunakan akun yang terdaftar di
              Supabase Authentication &amp; tabel <code>profiles</code>.
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
