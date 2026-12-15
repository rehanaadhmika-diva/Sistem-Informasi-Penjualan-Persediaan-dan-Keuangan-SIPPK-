"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { getPermissions } from "@/lib/auth";
import { jam, rupiah, tanggal } from "@/lib/format";
import { useStore } from "@/lib/store";
import { JENIS_LIST, Jenis } from "@/lib/types";
import { WARNA_JENIS, isStokKritis, itemJenis, labaTrx, namaDepan, sameDay, statusStok } from "@/lib/ui";
import Icon from "@/components/Icon";

export default function BerandaPage() {
  const { user, dataMode, loadingData, transaksi, produk } = useStore();
  const perms = getPermissions(user);
  const [rentang, setRentang] = useState<7 | 30>(7);

  const d = useMemo(() => {
    const now = new Date();
    const kemarin = new Date(now);
    kemarin.setDate(now.getDate() - 1);
    const selesai = transaksi.filter((t) => t.status === "Selesai");
    const hariIni = selesai.filter((t) => sameDay(t.waktu, now));
    const jual = hariIni.reduce((s, t) => s + t.total, 0);
    const labaHariIni = perms.canViewProfitReport ? hariIni.reduce((s, t) => s + labaTrx(t), 0) : 0;
    const jualKemarin = selesai.filter((t) => sameDay(t.waktu, kemarin)).reduce((s, t) => s + t.total, 0);
    const pct = jualKemarin > 0 ? ((jual - jualKemarin) / jualKemarin) * 100 : null;

    const tren = [];
    for (let i = rentang - 1; i >= 0; i--) {
      const hari = new Date(now);
      hari.setDate(now.getDate() - i);
      const seg: Record<Jenis, number> = { Bunga: 0, Pot: 0, Polybag: 0, Pupuk: 0 };
      selesai
        .filter((t) => sameDay(t.waktu, hari))
        .forEach((t) =>
          t.items.forEach((it) => {
            const j = itemJenis(it, produk);
            seg[j] += it.qty * it.hargaJual;
          })
        );
      const total = JENIS_LIST.reduce((s, j) => s + seg[j], 0);
      tren.push({
        label:
          rentang === 7
            ? hari.toLocaleDateString("id-ID", { weekday: "short" }) + ` (${hari.getDate()})`
            : String(hari.getDate()),
        seg,
        total,
        today: i === 0,
      });
    }

    const bulan = selesai.filter((t) => {
      const x = new Date(t.waktu);
      return x.getMonth() === now.getMonth() && x.getFullYear() === now.getFullYear();
    });
    const laris = new Map<string, { qty: number; omzet: number }>();
    bulan.forEach((t) =>
      t.items.forEach((i) => {
        const c = laris.get(i.nama) ?? { qty: 0, omzet: 0 };
        laris.set(i.nama, { qty: c.qty + i.qty, omzet: c.omzet + i.qty * i.hargaJual });
      })
    );

    return {
      jual,
      labaHariIni,
      pct,
      jumlah: hariIni.length,
      rata: hariIni.length ? jual / hariIni.length : 0,
      tren,
      maks: Math.max(1, ...tren.map((x) => x.total)),
      laris: Array.from(laris.entries())
        .sort((a, b) => b[1].qty - a[1].qty)
        .slice(0, 3),
      terbaru: [...selesai].sort((a, b) => b.waktu.localeCompare(a.waktu)).slice(0, 5),
    };
  }, [transaksi, produk, rentang, perms.canViewProfitReport]);

  const kritis = produk.filter(isStokKritis).sort((a, b) => a.stok - b.stok);
  const totalStok = produk.reduce((s, p) => s + p.stok, 0);
  const larisMaks = Math.max(1, ...d.laris.map(([, v]) => v.qty));

  return (
    <>
      {dataMode === "demo" && (
        <div className="banner" style={{ background: "#eef7f1", borderColor: "#bfe3cd", color: "var(--forest-dark)" }}>
          <Icon name="bell" size={18} />
          <span>
            Anda sedang melihat <b>Mode Demo</b> (data simulasi).{" "}
            {perms.canSwitchDataMode
              ? "Beralih ke Mode Produksi (Supabase) melalui panel kiri/atas untuk menggunakan data toko sebenarnya."
              : "Hubungi Pemilik jika ingin beralih ke Mode Produksi (Supabase)."}
          </span>
        </div>
      )}

      <section className="hero">
        <div>
          <div className="tag">
            <span className="badge">
              <i className="dot" /> Toko Buka
            </span>
            {new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </div>
          <h1>Selamat datang kembali, {namaDepan(user?.nama)}!</h1>
          <p>
            {perms.canViewProfitReport
              ? "Ringkasan aktual operasional kasir, persediaan, dan keuntungan hari ini terpantau di sini."
              : "Ringkasan aktual transaksi kasir dan status persediaan toko hari ini terpantau di sini."}
          </p>
        </div>
        <div className="btns">
          <Link href="/stok" className="btn">
            <Icon name="plus" size={18} /> Kelola Stok
          </Link>
          <Link href="/transaksi" className="btn primary">
            <Icon name="cart" size={18} /> Transaksi Baru (POS)
          </Link>
        </div>
      </section>

      {loadingData && produk.length === 0 && transaksi.length === 0 ? (
        <div className="card">
          <div className="empty">Memuat ringkasan data operasional dari server…</div>
        </div>
      ) : (
        <>
          <div className="grid-4">
            <div className="card stat">
              <div className="top">
                <span className="label">Total Penjualan Hari Ini</span>
                <span className="ico">
                  <Icon name="cash" />
                </span>
              </div>
              <div className="value">{rupiah(d.jual)}</div>
              <div className="foot">
                {d.pct !== null ? (
                  <span className={`trend ${d.pct < 0 ? "down" : ""}`}>
                    {d.pct >= 0 ? "↑" : "↓"} {Math.abs(d.pct).toFixed(1)}%
                  </span>
                ) : null}
                {d.pct !== null ? "dibanding kemarin" : "Belum ada pembanding kemarin"}
                {perms.canViewProfitReport && d.jumlah > 0 && (
                  <span style={{ width: "100%", color: "var(--forest-mid)", fontWeight: 600 }}>
                    Laba kotor: {rupiah(d.labaHariIni)}
                  </span>
                )}
              </div>
            </div>
            <div className="card stat">
              <div className="top">
                <span className="label">Transaksi Berhasil</span>
                <span className="ico">
                  <Icon name="receipt" />
                </span>
              </div>
              <div className="value">
                {d.jumlah}
                <small>Nota</small>
              </div>
              <div className="foot">
                Rata-rata per nota: <b>{rupiah(d.rata)}</b>
              </div>
            </div>
            <div className="card stat">
              <div className="top">
                <span className="label">Total Stok Tersedia</span>
                <span className="ico">
                  <Icon name="box" />
                </span>
              </div>
              <div className="value">
                {totalStok.toLocaleString("id-ID")}
                <small>unit</small>
              </div>
              <div className="foot">{produk.length} jenis barang terdaftar</div>
            </div>
            <div className="card stat alert">
              <div className="top">
                <span className="label">Peringatan Stok</span>
                <span className="ico">
                  <Icon name="warning" />
                </span>
              </div>
              <div className="value">
                {kritis.length}
                <small style={{ color: "var(--rose)" }}>item</small>
              </div>
              <div className="foot" style={{ color: "var(--rose)" }}>
                {kritis.length ? "Perlu restok segera" : "Semua stok aman"}
              </div>
            </div>
          </div>

          <div className="grid-main">
            <div className="stack">
              <div className="card">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <div>
                    <div className="card-title">
                      <Icon name="chart" size={20} /> Tren Penjualan
                    </div>
                    <div className="card-sub">Omzet {rentang} hari terakhir per jenis barang</div>
                  </div>
                  <div className="seg">
                    <button className={rentang === 7 ? "active" : ""} onClick={() => setRentang(7)}>
                      7 Hari
                    </button>
                    <button className={rentang === 30 ? "active" : ""} onClick={() => setRentang(30)}>
                      30 Hari
                    </button>
                  </div>
                </div>
                <div className="bars">
                  {d.tren.map((x, i) => (
                    <div key={i} className={`bar-col ${x.today ? "today" : ""}`} title={`${x.label}: ${rupiah(x.total)}`}>
                      <div className="bar-stack" style={{ height: `${(x.total / d.maks) * 88}%` }}>
                        {JENIS_LIST.map((j) => (
                          <div
                            key={j}
                            style={{ height: x.total ? `${(x.seg[j] / x.total) * 100}%` : 0, background: WARNA_JENIS[j] }}
                          />
                        ))}
                      </div>
                      <div className="bar-label">{rentang === 30 && i % 3 !== 0 ? "" : x.label}</div>
                    </div>
                  ))}
                </div>
                <div className="legend">
                  {JENIS_LIST.map((j) => (
                    <span key={j}>
                      <i style={{ background: WARNA_JENIS[j] }} />
                      {j}
                    </span>
                  ))}
                </div>
              </div>

              <div className="card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div className="card-title">
                      <Icon name="receipt" size={20} /> Transaksi Terkini
                    </div>
                    <div className="card-sub">5 transaksi terakhir yang diproses di kasir</div>
                  </div>
                  <Link href="/laporan" style={{ color: "var(--forest-mid)", fontWeight: 600 }}>
                    Lihat Semua ›
                  </Link>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>ID &amp; Waktu</th>
                        <th>Pelanggan</th>
                        <th>Rincian</th>
                        <th className="num">Total Bayar</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.terbaru.map((t) => (
                        <tr key={t.id}>
                          <td>
                            <b className="mono">#{t.id}</b>
                            <div className="muted" style={{ fontSize: 12 }}>
                              {tanggal(t.waktu)} · {jam(t.waktu)}
                            </div>
                          </td>
                          <td>{t.pelanggan}</td>
                          <td>
                            {t.items[0] ? (
                              <>
                                {t.items[0].qty}× {t.items[0].nama}
                                {t.items.length > 1 && <span className="muted"> +{t.items.length - 1} lainnya</span>}
                              </>
                            ) : (
                              "-"
                            )}
                          </td>
                          <td className="num">
                            <b>{rupiah(t.total)}</b>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {d.terbaru.length === 0 && <div className="empty">Belum ada transaksi selesai.</div>}
                </div>
              </div>
            </div>

            <div className="stack">
              <div className="card warn-list">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div className="card-title" style={{ color: "var(--rose)" }}>
                    <Icon name="warning" size={20} /> Peringatan Stok Menipis
                  </div>
                  {kritis.length > 0 && (
                    <Link href="/stok?status=menipis" style={{ color: "var(--forest-mid)", fontWeight: 600, fontSize: 12 }}>
                      Semua ({kritis.length}) ›
                    </Link>
                  )}
                </div>
                <div className="card-sub">Stok berada pada atau di bawah batas minimum.</div>
                {kritis.length === 0 && <div className="empty">Semua stok aman.</div>}
                {kritis.slice(0, 4).map((p) => {
                  const st = statusStok(p);
                  return (
                    <div key={p.id} className="warn-item">
                      <div>
                        <b>{p.nama}</b>
                        <small>{st === "habis" ? "Habis (0 unit)" : `Sisa ${p.stok} unit`}</small>{" "}
                        <span className="muted" style={{ fontSize: 12 }}>
                          (Min: {p.stokMin})
                        </span>
                      </div>
                      <Link href="/stok" className="btn primary small">
                        Restock
                      </Link>
                    </div>
                  );
                })}
              </div>

              <div className="card">
                <div className="card-title">
                  <Icon name="trend" size={20} /> Produk Terlaris
                </div>
                <div className="card-sub">Top 3 bulan ini berdasarkan jumlah terjual</div>
                {d.laris.length === 0 && <div className="empty">Belum ada data penjualan bulan ini.</div>}
                {d.laris.map(([nama, v]) => (
                  <div key={nama} style={{ marginBottom: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <b>{nama}</b>
                      <b className="mono">{v.qty} terjual</b>
                    </div>
                    <div className="progress">
                      <div style={{ width: `${(v.qty / larisMaks) * 100}%` }} />
                    </div>
                    <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                      Omzet {rupiah(v.omzet)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
